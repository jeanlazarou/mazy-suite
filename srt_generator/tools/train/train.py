#
# Fine-tune whisper on one singer's corrected songs, with LoRA.
#
# Only small low-rank adapters on the attention layers are trained; the
# 1.5 billion original weights stay frozen. That limits how far the model
# can move, which is what protects it from overfitting on a few hours of
# singing, and it keeps the alignment heads the base model was chosen for
# close to what they were. At the end the adapters are merged into the
# weights and the result is saved as an ordinary whisper checkpoint that
# `srt_generator --model <file>` loads.
#
# Runs on the Mac's GPU (mps). Uses only what the project already installs.
#
# Usage:
#   uv run python tools/train/train.py tmp/train/train.npz \
#       --heldout tmp/train/heldout.npz -o tmp/models/singer-v1.pt
#

import argparse
import json
import math
import random
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

import whisper
from whisper import _ALIGNMENT_HEADS
from whisper.audio import log_mel_spectrogram, pad_or_trim
from whisper.tokenizer import get_tokenizer

BASE = "large-v3"
QUANTUM = 0.02


class LoRALinear(nn.Module):
    """A frozen linear layer plus a trainable low-rank correction."""

    def __init__(self, base, rank, alpha):
        super().__init__()
        self.base = base
        self.scale = alpha / rank
        self.down = nn.Parameter(torch.empty(rank, base.in_features))
        self.up = nn.Parameter(torch.zeros(base.out_features, rank))
        nn.init.kaiming_uniform_(self.down, a=math.sqrt(5))

    def forward(self, x):
        return self.base(x) + (x @ self.down.T @ self.up.T) * self.scale

    def merged(self):
        weight = self.base.weight.data + (self.up @ self.down) * self.scale
        self.base.weight.data.copy_(weight)
        return self.base


def attention_layers(model):
    """Every attention block: encoder self, decoder self and cross."""
    for block in list(model.encoder.blocks) + list(model.decoder.blocks):
        yield block.attn
        if block.cross_attn is not None:
            yield block.cross_attn


def add_lora(model, rank, alpha):
    for attention in attention_layers(model):
        for name in ("query", "key", "value", "out"):
            setattr(attention, name, LoRALinear(getattr(attention, name), rank, alpha))


def merge_lora(model):
    for attention in attention_layers(model):
        for name in ("query", "key", "value", "out"):
            layer = getattr(attention, name)
            if isinstance(layer, LoRALinear):
                setattr(attention, name, layer.merged())


def load_windows(path):
    data = np.load(path)
    index = json.loads(str(data["index"]))
    return [(data[f"a{i:05d}"], window) for i, window in enumerate(index)]


def target(tokenizer, lines, timestamps):
    """The token sequence whisper should produce for one window.

    With timestamps: <|t0|> line <|t1|> for each line, the format whisper
    learned segment times from. Without: the text alone, the form forced
    alignment decodes. Training on both teaches the voice to both.
    """
    prefix = list(tokenizer.sot_sequence)

    if timestamps:
        body = []
        for start, end, text in lines:
            body.append(tokenizer.timestamp_begin + min(1500, round(start / QUANTUM)))
            body += tokenizer.encode(" " + text)
            body.append(tokenizer.timestamp_begin + min(1500, round(end / QUANTUM)))
    else:
        prefix.append(tokenizer.no_timestamps)
        body = tokenizer.encode(" " + " ".join(text for _, _, text in lines))

    return prefix, body + [tokenizer.eot]


def mel_for(audio, n_mels, device):
    return log_mel_spectrogram(
        pad_or_trim(torch.from_numpy(audio)), n_mels
    ).to(device)[None]


def loss_on(model, tokenizer, audio, lines, timestamps, device):
    """Mean cross-entropy over the tokens after the fixed prefix."""
    prefix, body = target(tokenizer, lines, timestamps)
    tokens = torch.tensor([prefix + body], device=device)
    features = model.encoder(mel_for(audio, model.dims.n_mels, device))
    logits = model.decoder(tokens[:, :-1], features)
    first = len(prefix) - 1

    return F.cross_entropy(logits[0, first:].float(), tokens[0, first + 1 :])


@torch.no_grad()
def evaluate(model, tokenizer, windows, device):
    model.eval()
    result = {}

    for timestamps in (True, False):
        losses = [
            loss_on(model, tokenizer, audio, w["lines"], timestamps, device).item()
            for audio, w in windows
        ]
        result["with timestamps" if timestamps else "text only"] = float(
            np.mean(losses)
        )

    return result


def memory_gb():
    if torch.backends.mps.is_available():
        return torch.mps.driver_allocated_memory() / 1e9
    return float("nan")


def main(argv=None):
    parser = argparse.ArgumentParser(prog="train")
    parser.add_argument("train", type=Path)
    parser.add_argument("--heldout", type=Path)
    parser.add_argument("-o", "--output", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--lr", type=float, default=1e-4)
    parser.add_argument("--rank", type=int, default=16)
    parser.add_argument("--alpha", type=float, default=32)
    parser.add_argument("--accumulate", type=int, default=8)
    parser.add_argument("--max-windows", type=int, default=None,
                        help="train on this many windows only (a speed test)")
    parser.add_argument("--no-train", action="store_true",
                        help="save the base model unchanged (a round-trip test)")
    parser.add_argument("--device", default="mps")
    parser.add_argument("--seed", type=int, default=0)
    args = parser.parse_args(argv)

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    device = args.device

    model = whisper.load_model(BASE, device="cpu")
    # the alignment mask is a sparse tensor, which mps cannot hold
    model.register_buffer(
        "alignment_heads", model.alignment_heads.to_dense(), persistent=False
    )
    model.requires_grad_(False)
    add_lora(model, args.rank, args.alpha)
    model.to(device)

    tokenizer = get_tokenizer(
        True, num_languages=model.num_languages, language="en", task="transcribe"
    )
    train = load_windows(args.train)[: args.max_windows]
    heldout = load_windows(args.heldout) if args.heldout else []
    report = {"base": BASE, "args": {k: str(v) for k, v in vars(args).items()}}

    trainable = [p for p in model.parameters() if p.requires_grad]
    print(f"{sum(p.numel() for p in trainable) / 1e6:.1f}M trainable parameters, "
          f"{len(train)} training windows, {len(heldout)} held-out")

    if heldout:
        started = time.time()
        report["heldout before"] = evaluate(model, tokenizer, heldout, device)
        print(f"held-out loss before: {report['heldout before']} "
              f"({time.time() - started:.0f} s)")

    if not args.no_train:
        optimizer = torch.optim.AdamW(trainable, lr=args.lr, weight_decay=0.01)
        steps = args.epochs * math.ceil(len(train) / args.accumulate)
        warmup = max(1, steps // 10)
        schedule = torch.optim.lr_scheduler.LambdaLR(
            optimizer,
            lambda s: min(1.0, (s + 1) / warmup)
            * 0.5 * (1 + math.cos(math.pi * min(1.0, s / steps))),
        )

        started = time.time()
        step = 0
        report["epochs"] = []

        for epoch in range(args.epochs):
            model.train()
            order = list(range(len(train)))
            random.shuffle(order)
            losses = []

            for n, i in enumerate(order):
                audio, window = train[i]
                timestamps = random.random() < 0.5
                loss = loss_on(model, tokenizer, audio, window["lines"],
                               timestamps, device)
                (loss / args.accumulate).backward()
                losses.append(loss.item())

                if (n + 1) % args.accumulate == 0 or n + 1 == len(order):
                    torch.nn.utils.clip_grad_norm_(trainable, 1.0)
                    optimizer.step()
                    schedule.step()
                    optimizer.zero_grad(set_to_none=True)
                    step += 1

                if n == 2 and epoch == 0:
                    per = (time.time() - started) / 3
                    print(f"  {per:.1f} s per window, {memory_gb():.1f} GB on the GPU; "
                          f"about {per * len(train) * args.epochs / 60:.0f} min to train")

            elapsed = time.time() - started
            report["epochs"].append({"loss": float(np.mean(losses)),
                                     "minutes": elapsed / 60})
            print(f"epoch {epoch + 1}: training loss {np.mean(losses):.3f}, "
                  f"{elapsed / 60:.1f} min, {memory_gb():.1f} GB")

        report["seconds per window"] = (time.time() - started) / (
            len(train) * args.epochs
        )
        report["peak GB"] = memory_gb()

        if heldout:
            report["heldout after"] = evaluate(model, tokenizer, heldout, device)
            print(f"held-out loss after: {report['heldout after']}")

    merge_lora(model)
    model.to("cpu")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "dims": vars(model.dims),
            "model_state_dict": {
                k: v.half() for k, v in model.state_dict().items()
            },
            "alignment_heads": _ALIGNMENT_HEADS[BASE].decode(),
        },
        args.output,
    )
    args.output.with_suffix(".json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"saved {args.output}")


if __name__ == "__main__":
    main()
