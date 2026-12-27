//! Reading and writing the tags of MP3 files.
//!
//! The same rules as `tags.py` in mp3-playlist-manager: a file keeps its ID3
//! version (2.3 or 2.4), the tags this app doesn't know, and its audio.

use id3::frame::{Picture, PictureType};
use id3::{ErrorKind, Tag, TagLike, Version};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
pub struct Mp3File {
    pub path: String,
    pub name: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub year: Option<i32>,
    pub cover_art: Option<Vec<u8>>,
}

/// What to change in a file. A tag left out stays; an empty text removes it.
#[derive(Deserialize, Default)]
pub struct Changes {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub year: Option<String>,
    pub cover: Option<Vec<u8>>, // JPEG
}

pub fn read_directory(dir: &Path) -> Result<Vec<Mp3File>, String> {
    let entries = fs::read_dir(dir).map_err(|e| e.to_string())?;
    let mut files: Vec<PathBuf> = entries.flatten().map(|entry| entry.path()).filter(|path| is_mp3(path)).collect();
    files.sort();
    Ok(files.iter().map(|path| read_file(path)).collect())
}

fn is_mp3(path: &Path) -> bool {
    let hidden = path.file_name().map_or(true, |name| name.to_string_lossy().starts_with('.'));
    !hidden && path.is_file() && path.extension().map_or(false, |ext| ext.eq_ignore_ascii_case("mp3"))
}

fn read_file(path: &Path) -> Mp3File {
    // A tag that can't be read shows as none; saving then fails and says so
    let tag = read_tag(path).map(|(tag, _)| tag).unwrap_or_else(|_| Tag::new());
    let cover = tag
        .pictures()
        .find(|picture| picture.picture_type == PictureType::CoverFront)
        .or_else(|| tag.pictures().next())
        .map(|picture| picture.data.clone());
    let text = |value: Option<&str>| value.map(|v| v.replace('\0', ", ")).filter(|v| !v.trim().is_empty());

    Mp3File {
        path: path.to_string_lossy().into_owned(),
        name: path.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
        title: text(tag.title()),
        artist: text(tag.artist()),
        album: text(tag.album()),
        year: tag.date_recorded().map(|date| date.year).or_else(|| tag.year()),
        cover_art: cover,
    }
}

/// The file's tag and the version to write it in. A file with only an ID3v1
/// tag starts from what that one says.
fn read_tag(path: &Path) -> Result<(Tag, Version), String> {
    match Tag::read_from_path(path) {
        Ok(tag) => {
            let version = if tag.version() == Version::Id3v24 { Version::Id3v24 } else { Version::Id3v23 };
            Ok((tag, version))
        }
        Err(err) if matches!(err.kind, ErrorKind::NoTag) => match id3::v1::Tag::read_from_path(path) {
            Ok(old) => Ok((from_v1(&old), Version::Id3v23)),
            Err(err) if matches!(err.kind, ErrorKind::NoTag) => Ok((Tag::new(), Version::Id3v23)),
            Err(err) => Err(err.to_string()),
        },
        Err(err) => Err(err.to_string()),
    }
}

fn from_v1(old: &id3::v1::Tag) -> Tag {
    let mut tag = Tag::new();
    let track = old.track.filter(|&track| track > 0).map(|track| track.to_string()).unwrap_or_default();
    let texts = [("TIT2", &old.title), ("TPE1", &old.artist), ("TALB", &old.album), ("TYER", &old.year), ("TRCK", &track)];
    for (id, value) in texts {
        let value = value.trim();
        if !value.is_empty() {
            tag.set_text(id, value);
        }
    }
    if let Some(genre) = old.genre() {
        tag.set_genre(genre);
    }
    tag
}

/// Changes a file's tags. The work is done on a copy beside the file, which
/// takes its place only once its audio is found identical.
pub fn update_file(path: &Path, changes: &Changes) -> Result<(), String> {
    // The file itself, not a link to it
    let path = fs::canonicalize(path).map_err(|e| e.to_string())?;
    if fs::metadata(&path).map_err(|e| e.to_string())?.permissions().readonly() {
        return Err("the file is read-only".to_string());
    }

    let (mut tag, version) = read_tag(&path)?;
    apply(&mut tag, version, changes)?;

    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let copy = path.with_file_name(format!(".{name}.tagging"));
    let result = write_copy(&path, &copy, &tag, version)
        .and_then(|()| fs::rename(&copy, &path).map_err(|e| e.to_string()));
    if result.is_err() {
        let _ = fs::remove_file(&copy);
    }
    result
}

fn write_copy(path: &Path, copy: &Path, tag: &Tag, version: Version) -> Result<(), String> {
    // Not `tag.write_to_path`: with an extended header in the old tag, id3
    // 1.16 miscounts its length and leaves its last bytes before the audio
    let before = fs::read(path).map_err(|e| e.to_string())?;
    let mut content = Vec::new();
    tag.write_to(&mut content, version).map_err(|e| e.to_string())?;
    content.extend_from_slice(audio(&before));

    fs::copy(path, copy).map_err(|e| e.to_string())?; // with its permissions
    fs::write(copy, &content).map_err(|e| e.to_string())?;

    let after = fs::read(copy).map_err(|e| e.to_string())?;
    if audio(&before) != audio(&after) {
        return Err("the audio would have changed".to_string());
    }
    Ok(())
}

/// A file's content without the ID3v2 tag it begins with
fn audio(content: &[u8]) -> &[u8] {
    if content.len() < 10 || &content[..3] != b"ID3" {
        return content;
    }
    let size = content[6..10].iter().fold(0usize, |size, &byte| size << 7 | (byte & 0x7f) as usize);
    let footer = if content[5] & 0x10 != 0 { 10 } else { 0 };
    content.get(10 + size + footer..).unwrap_or_default()
}

fn apply(tag: &mut Tag, version: Version, changes: &Changes) -> Result<(), String> {
    for (id, value) in [("TIT2", &changes.title), ("TPE1", &changes.artist), ("TALB", &changes.album)] {
        if let Some(value) = value {
            set_or_remove(tag, id, value);
        }
    }

    if let Some(year) = &changes.year {
        let year = year.trim();
        if !year.is_empty() && !matches!(year.parse(), Ok(1..=9999)) {
            return Err(format!("\"{year}\" isn't a year"));
        }
        // Each version has its own field for it, and never both
        tag.remove("TYER");
        tag.remove("TDRC");
        set_or_remove(tag, if version == Version::Id3v24 { "TDRC" } else { "TYER" }, year);
    }

    if let Some(cover) = &changes.cover {
        // "Other" too: some programs give the cover that type
        tag.remove_picture_by_type(PictureType::Other);
        tag.remove_picture_by_type(PictureType::CoverFront);
        tag.add_frame(Picture {
            mime_type: "image/jpeg".to_string(),
            picture_type: PictureType::CoverFront,
            description: "Cover".to_string(),
            data: cover.clone(),
        });
    }
    Ok(())
}

fn set_or_remove(tag: &mut Tag, id: &str, value: &str) {
    tag.remove(id);
    if !value.trim().is_empty() {
        tag.set_text(id, value.trim());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const AUDIO: &[u8] = b"\xff\xfb\x90\x00 not really sound, only bytes to find again";

    /// A folder of its own for each test, removed at the end
    struct Folder(PathBuf);

    impl Folder {
        fn new(name: &str) -> Folder {
            let dir = std::env::temp_dir().join(format!("cover_ed-{}-{name}", std::process::id()));
            fs::create_dir_all(&dir).unwrap();
            Folder(dir)
        }

        fn song(&self, name: &str, version: Version, texts: &[(&str, &str)]) -> PathBuf {
            let path = self.0.join(name);
            fs::write(&path, AUDIO).unwrap();
            let mut tag = Tag::new();
            texts.iter().for_each(|(id, value)| tag.set_text(*id, *value));
            if !texts.is_empty() {
                tag.write_to_path(&path, version).unwrap();
            }
            path
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn text(path: &Path, id: &str) -> Option<String> {
        Tag::read_from_path(path).unwrap().get(id).and_then(|frame| frame.content().text().map(String::from))
    }

    fn year(value: &str) -> Changes {
        Changes { year: Some(value.to_string()), ..Default::default() }
    }

    #[test]
    fn the_year_is_read_and_written_in_the_field_of_the_version() {
        let folder = Folder::new("year");
        let v23 = folder.song("a.mp3", Version::Id3v23, &[("TIT2", "A"), ("TYER", "2020")]);
        let v24 = folder.song("b.mp3", Version::Id3v24, &[("TIT2", "B"), ("TDRC", "2019-05-01")]);
        assert_eq!(read_file(&v23).year, Some(2020));
        assert_eq!(read_file(&v24).year, Some(2019));

        for path in [&v23, &v24] {
            update_file(path, &year("2022")).unwrap();
            assert_eq!(read_file(path).year, Some(2022));
        }
        assert_eq!((text(&v23, "TYER").as_deref(), text(&v23, "TDRC")), (Some("2022"), None));
        assert_eq!((text(&v24, "TDRC").as_deref(), text(&v24, "TYER")), (Some("2022"), None));
        assert_eq!(Tag::read_from_path(&v23).unwrap().version(), Version::Id3v23);
        assert_eq!(Tag::read_from_path(&v24).unwrap().version(), Version::Id3v24);
    }

    #[test]
    fn a_year_can_be_removed_but_not_be_nonsense() {
        let folder = Folder::new("no-year");
        let path = folder.song("a.mp3", Version::Id3v24, &[("TIT2", "A"), ("TYER", "2020"), ("TDRC", "2020")]);
        assert!(update_file(&path, &year("soon")).is_err());
        assert_eq!(read_file(&path).year, Some(2020));
        update_file(&path, &year("")).unwrap();
        assert_eq!(read_file(&path).year, None);
    }

    #[test]
    fn what_is_not_changed_stays() {
        let folder = Folder::new("stays");
        let path = folder.song("a.mp3", Version::Id3v23, &[("TIT2", "A"), ("TPE1", "Me"), ("TRCK", "4"), ("TBPM", "120")]);
        update_file(&path, &Changes { title: Some("New".into()), artist: Some("".into()), ..Default::default() }).unwrap();
        assert_eq!(text(&path, "TIT2").as_deref(), Some("New"));
        assert_eq!(text(&path, "TPE1"), None);
        assert_eq!(text(&path, "TRCK").as_deref(), Some("4"));
        assert_eq!(text(&path, "TBPM").as_deref(), Some("120"));
        assert_eq!(audio(&fs::read(&path).unwrap()), AUDIO);
        assert_eq!(fs::read_dir(&folder.0).unwrap().count(), 1); // no copy left
    }

    #[test]
    fn an_id3v1_tag_is_read_and_carried_over() {
        let folder = Folder::new("v1");
        let path = folder.song("03-file.mp3", Version::Id3v24, &[]);
        let mut old = [0u8; 128];
        for (at, value) in [(0, "TAG"), (3, "Real title"), (33, "Me"), (63, "Album"), (93, "2018")] {
            old[at..at + value.len()].copy_from_slice(value.as_bytes());
        }
        old[126] = 7; // track
        fs::write(&path, [AUDIO, &old].concat()).unwrap();
        assert_eq!(read_file(&path).title.as_deref(), Some("Real title"));

        update_file(&path, &Changes { cover: Some(vec![1, 2, 3]), ..Default::default() }).unwrap();
        let file = read_file(&path);
        assert_eq!((file.title.as_deref(), file.artist.as_deref(), file.year), (Some("Real title"), Some("Me"), Some(2018)));
        assert_eq!(text(&path, "TRCK").as_deref(), Some("7"));
    }

    #[test]
    fn an_extended_header_leaves_nothing_behind() {
        let folder = Folder::new("extended");
        let path = folder.song("a.mp3", Version::Id3v24, &[("TIT2", "A"), ("TPE1", "Me")]);
        let content = fs::read(&path).unwrap();
        let frames = &content[10..content.len() - AUDIO.len()];
        let extended = [0, 0, 0, 12, 1, 0x20, 5, 0, 0, 0, 0, 0]; // with a checksum
        let size = extended.len() + frames.len();
        let header = [b'I', b'D', b'3', 4, 0, 0x40, 0, 0, (size >> 7) as u8, (size & 0x7f) as u8];
        fs::write(&path, [&header[..], &extended, frames, AUDIO].concat()).unwrap();
        assert_eq!(read_file(&path).title.as_deref(), Some("A"));

        update_file(&path, &Changes { album: Some("B".into()), ..Default::default() }).unwrap();
        assert_eq!(audio(&fs::read(&path).unwrap()), AUDIO);
        assert_eq!(text(&path, "TPE1").as_deref(), Some("Me"));
    }

    #[test]
    fn a_file_without_title_does_not_get_one() {
        let folder = Folder::new("untitled");
        let path = folder.song("03-file.mp3", Version::Id3v24, &[]);
        let file = read_file(&path);
        assert_eq!((file.title, file.name.as_str()), (None, "03-file"));
        update_file(&path, &Changes { album: Some("B".into()), ..Default::default() }).unwrap();
        assert_eq!(read_file(&path).title, None);
    }

    #[test]
    fn a_new_cover_replaces_the_old_one_whatever_its_type() {
        let folder = Folder::new("cover");
        let path = folder.song("a.mp3", Version::Id3v24, &[("TIT2", "A")]);
        let mut tag = Tag::read_from_path(&path).unwrap();
        for (picture_type, data) in [(PictureType::Other, 1), (PictureType::CoverBack, 2)] {
            tag.add_frame(Picture { mime_type: "image/png".into(), picture_type, description: String::new(), data: vec![data] });
        }
        tag.write_to_path(&path, Version::Id3v24).unwrap();
        assert_eq!(read_file(&path).cover_art, Some(vec![1]));

        update_file(&path, &Changes { cover: Some(vec![9]), ..Default::default() }).unwrap();
        assert_eq!(read_file(&path).cover_art, Some(vec![9]));
        assert_eq!(Tag::read_from_path(&path).unwrap().pictures().count(), 2); // the back cover stays
    }

    #[test]
    fn lists_mp3_files_whatever_the_case_and_no_hidden_ones() {
        let folder = Folder::new("list");
        for name in ["b.MP3", "a.mp3", "._a.mp3", "notes.txt"] {
            folder.song(name, Version::Id3v24, &[]);
        }
        let names: Vec<String> = read_directory(&folder.0).unwrap().into_iter().map(|file| file.name).collect();
        assert_eq!(names, ["a", "b"]);
        assert!(read_directory(&folder.0.join("gone")).is_err());
    }

    #[test]
    fn a_read_only_file_is_left_alone() {
        let folder = Folder::new("read-only");
        let path = folder.song("a.mp3", Version::Id3v24, &[("TYER", "2020")]);
        let mut permissions = fs::metadata(&path).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&path, permissions).unwrap();
        assert!(update_file(&path, &year("2022")).unwrap_err().contains("read-only"));
        assert_eq!(read_file(&path).year, Some(2020));
    }
}
