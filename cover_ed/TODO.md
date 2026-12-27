# To do

1. preview and be able to crop the image :ok_hand:
2. crop image to width 500 before saving :ok_hand:
3. bulk update problem: should not contain track title, not sure about authors, but missing cover :ok_hand:
4. year issue, saved as "unkown text information" but id3 crate source code uses the correct tag (it always wrote `TYER`, which ID3 2.4 replaced by `TDRC`) :ok_hand:
5. version display :ok_hand:
6. refactor code  :ok_hand:
7. improve card display  :ok_hand:
8. default to dark mode :ok_hand:
9.  bulk save to test (is `BulkEditOptions` necessary?) :ok_hand:

## To check

1. drop image for cover art did not work (on ubuntu): Tauri took the drop for itself, `dragDropEnabled` is now off
