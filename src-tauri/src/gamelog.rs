//! The game's log, live. READ-ONLY: it only listens, and nothing touches the game.
//!
//! The game writes `EE.log` in bursts, often 10 to 20 seconds late, and the inventory's text is gone
//! from its memory by then. It also sends each line to Windows' debug output, where one program at a
//! time may listen (DebugView does the same). This listens there for the lines that say the
//! inventory arrived, keeps nothing, and ignores every other line and every other program.

/// What a line says about the inventory.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Notice {
    /// It just arrived: after a login or a trip, or with a mission's results.
    Arrived,
    /// The game goes on with the one that came with the last mission: the next "arrived" is that.
    Reused,
}

const NOTICES: [(&[u8], Notice); 3] = [
    (b"OnInventoryResults, body size=", Notice::Arrived),
    (b"CommitInventoryChangesCallback - Success", Notice::Arrived),
    (b"Using cached inventory data", Notice::Reused),
];

/// What `text` says about the inventory, if anything.
pub fn notice(text: &[u8]) -> Option<Notice> {
    NOTICES.iter().find(|(line, _)| memchr::memmem::find(text, line).is_some()).map(|&(_, notice)| notice)
}

/// The process that sent a debug message, and its text, up to the first zero.
fn message(buffer: &[u8]) -> Option<(u32, &[u8])> {
    let (pid, text) = buffer.split_first_chunk::<4>()?;
    let end = memchr::memchr(0, text).unwrap_or(text.len());
    Some((u32::from_le_bytes(*pid), &text[..end]))
}

#[cfg(windows)]
pub use listener::Listener;

#[cfg(windows)]
mod listener {
    use std::{io, ptr::null};

    use windows_sys::{
        Win32::{
            Foundation::{
                CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, INVALID_HANDLE_VALUE, WAIT_OBJECT_0,
            },
            System::{
                Memory::{
                    CreateFileMappingW, FILE_MAP_READ, MEMORY_MAPPED_VIEW_ADDRESS, MapViewOfFile, PAGE_READWRITE,
                    UnmapViewOfFile,
                },
                Threading::{CreateEventW, SetEvent, WaitForSingleObject},
            },
        },
        w,
    };

    /// Set by Windows: a process ID and up to 4 KB of text.
    const BUFFER: usize = 4096;
    /// How long `next` waits for a message.
    const WAIT_MS: u32 = 500;

    struct Handle(HANDLE);

    impl Handle {
        fn new(raw: HANDLE) -> io::Result<Self> {
            if raw.is_null() { Err(io::Error::last_os_error()) } else { Ok(Self(raw)) }
        }
    }

    impl Drop for Handle {
        fn drop(&mut self) {
            // SAFETY: the handle was opened here, is valid, and is closed once.
            unsafe { CloseHandle(self.0) };
        }
    }

    /// Windows' debug output, held while this lives. A program that writes there waits for the
    /// listener, so nothing slow may run between two calls of `next`.
    pub struct Listener {
        view: MEMORY_MAPPED_VIEW_ADDRESS,
        ready: Handle,
        sent: Handle,
        _mapping: Handle,
    }

    impl Drop for Listener {
        fn drop(&mut self) {
            // SAFETY: the view was mapped in `open` and is unmapped once.
            unsafe { UnmapViewOfFile(self.view) };
        }
    }

    impl Listener {
        /// Starts to listen. `None` if another program already does: it is left alone.
        pub fn open() -> io::Result<Option<Self>> {
            // SAFETY: plain Win32 calls with constant names; every result is checked.
            unsafe {
                let ready = Handle::new(CreateEventW(null(), 0, 0, w!("DBWIN_BUFFER_READY")))?;
                if GetLastError() == ERROR_ALREADY_EXISTS {
                    return Ok(None);
                }
                let sent = Handle::new(CreateEventW(null(), 0, 0, w!("DBWIN_DATA_READY")))?;
                let mapping = Handle::new(CreateFileMappingW(
                    INVALID_HANDLE_VALUE,
                    null(),
                    PAGE_READWRITE,
                    0,
                    BUFFER as u32,
                    w!("DBWIN_BUFFER"),
                ))?;
                let view = MapViewOfFile(mapping.0, FILE_MAP_READ, 0, 0, BUFFER);
                if view.Value.is_null() {
                    return Err(io::Error::last_os_error());
                }
                Ok(Some(Self { view, ready, sent, _mapping: mapping }))
            }
        }

        /// The next message's process and `check` of its text, or `None` after a short silence.
        pub fn next<T>(&self, check: impl FnOnce(&[u8]) -> T) -> Option<(u32, T)> {
            let mut copy = [0u8; BUFFER];
            // SAFETY: both events live as long as `self`, and the view holds `BUFFER` bytes. Its
            // writer waits for the next `SetEvent`, so the copy is made while nobody writes.
            unsafe {
                SetEvent(self.ready.0);
                if WaitForSingleObject(self.sent.0, WAIT_MS) != WAIT_OBJECT_0 {
                    return None;
                }
                std::ptr::copy_nonoverlapping(self.view.Value.cast::<u8>(), copy.as_mut_ptr(), BUFFER);
            }
            super::message(&copy).map(|(pid, text)| (pid, check(text)))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_when_the_inventory_arrives() {
        let says = |line: &str| notice(line.as_bytes());
        assert_eq!(says("10.347 Sys [Info]: OnInventoryResults, body size=339351\n"), Some(Notice::Arrived));
        assert_eq!(says("460.9 Sys [Info]: CommitInventoryChangesCallback - Success!(Attempt #0)"), Some(Notice::Arrived));
        assert_eq!(
            says("473.559 Sys [Info]: Using cached inventory data instead of performing sync"),
            Some(Notice::Reused)
        );
        assert_eq!(says("10.375 Sys [Info]: OnInventoryResults completed in 28ms"), None);
        assert_eq!(says("460.634 Game [Info]: CommitInventoryChangesToDB"), None);
        assert_eq!(says("10.018 Sys [Info]: Logged in Orvane"), None);
        assert_eq!(says(""), None);
    }

    #[test]
    fn reads_a_message() {
        assert_eq!(message(b"\x07\x00\x00\x00line\0old rest"), Some((7, b"line".as_slice())));
        assert_eq!(message(b"\x07\x00\x00\x00line"), Some((7, b"line".as_slice())));
        assert_eq!(message(b"\x07"), None);
    }

    /// The Windows part, with this test's own messages: never the game's.
    #[cfg(windows)]
    #[test]
    fn hears_a_process() {
        let Some(listener) = Listener::open().unwrap() else {
            println!("skipped: another program is listening");
            return;
        };
        assert!(Listener::open().unwrap().is_none(), "one listener at a time");
        let sender = std::thread::spawn(|| {
            let line = b"1.0 Sys [Info]: OnInventoryResults, body size=1\0";
            // SAFETY: a zero-ended text that outlives the call.
            unsafe { windows_sys::Win32::System::Diagnostics::Debug::OutputDebugStringA(line.as_ptr()) };
        });
        let heard = (0..40).any(|_| listener.next(notice) == Some((std::process::id(), Some(Notice::Arrived))));
        sender.join().unwrap();
        assert!(heard);
    }
}
