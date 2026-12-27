from pathlib import Path
from typing import List, Optional

from .exceptions import PlaylistManagerError
from .tags import wanted_tags, write_tags

class PlaylistManager:
    """Manages MP3 playlist operations including metadata and cover art updates."""
    
    def __init__(self, input_dir: str, output_dir: str, playlist_file: Optional[str] = None):
        self.input_dir = Path(input_dir)
        self.output_dir = Path(output_dir)
        self.playlist_file = Path(playlist_file) if playlist_file else None
        
        self._validate_dirs()
        if playlist_file:
            self._validate_playlist_file()

    def _validate_dirs(self) -> None:
        """Validate input and output directories exist and are different."""
        if not self.input_dir.is_dir():
            raise PlaylistManagerError(f"Input directory not found: {self.input_dir}")
        if not self.output_dir.is_dir():
            raise PlaylistManagerError(f"Output directory not found: {self.output_dir}")
        if self.input_dir.resolve() == self.output_dir.resolve():
            raise PlaylistManagerError("Input and output directories cannot be the same")

    def _validate_playlist_file(self) -> None:
        """Validate playlist file exists."""
        if not self.playlist_file or not self.playlist_file.is_file():
            raise PlaylistManagerError(f"Playlist file not found: {self.playlist_file}")

    def process_track(
        self,
        source: Path,
        target: Path,
        track_data: dict,
        album: str,
        track_num: int,
        cover_path: Optional[Path] = None
    ) -> None:
        """Process a single track, updating its metadata and optionally adding cover art."""
        try:
            import shutil
            shutil.copy2(source, target)
            
            cover = cover_path.read_bytes() if cover_path else None
            write_tags(target, wanted_tags(track_data, album, track_num, cover))

        except Exception as e:
            raise PlaylistManagerError(f"Failed to process track {source.name}: {e}")

    def process_playlist(self, cover_path: Optional[Path] = None, verbose: bool = False) -> List[Path]:
        """Process the entire playlist, copying files and updating metadata."""
        import json
        try:
            with open(self.playlist_file) as f:
                data = json.load(f)
        except Exception as e:
            raise PlaylistManagerError(f"Failed to read playlist file: {e}")
            
        album = data["title"]
        tracks = data["playlist"]
        processed_files = []

        for i, track in enumerate(tracks, 1):
            filename = Path(track["url"]).name
            source = self.input_dir / filename
            target = self.output_dir / filename

            if not source.is_file():
                print(f"Warning: Source file not found: {source}")
                continue

            self.process_track(source, target, track, album, i, cover_path)
            processed_files.append(target)
            
            if verbose:
                print(f"Processed: {filename}")
            else:
                print(".", end="", flush=True)

        if not verbose:
            print()  # New line after progress dots
            
        return processed_files
