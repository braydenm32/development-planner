// Closing the window or quitting: the app holds it while the page writes what it was waiting to
// write (the plan's last edit, the project's file in the projects folder), then closes. The page
// is asked once; it says when it's done, and the app closes then, or after CLOSE_WAIT whatever
// happens, so it can always close.
//
// No Tauri in here, so it is tested on its own (`rustc --test src/closing.rs`).

use std::sync::Mutex;
use std::time::Duration;

/// The longest the app waits for the page before closing anyway.
pub const CLOSE_WAIT: Duration = Duration::from_secs(3);

#[derive(Clone, Copy, Debug, PartialEq)]
enum Stage {
    Open,
    Asked,
    Done,
}

/// What to do with a request to close the window or quit.
#[derive(Debug, PartialEq)]
pub enum Hold {
    /// Hold it and ask the page now (the first request).
    Ask,
    /// Hold it: the page was asked and isn't done yet.
    Wait,
    /// Let it go: the page is done, or the wait is over.
    Go,
}

pub struct Closing(Mutex<Stage>);

impl Default for Closing {
    fn default() -> Self {
        Closing(Mutex::new(Stage::Open))
    }
}

impl Closing {
    fn stage(&self) -> std::sync::MutexGuard<'_, Stage> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The window is to close, or the app to quit.
    pub fn request(&self) -> Hold {
        let mut s = self.stage();
        match *s {
            Stage::Open => {
                *s = Stage::Asked;
                Hold::Ask
            }
            Stage::Asked => Hold::Wait,
            Stage::Done => Hold::Go,
        }
    }

    /// The page is done, or the wait is over: true the first time after the page was asked, when
    /// the app should close now. Never true unasked, so the page can't close the app on its own.
    pub fn finish(&self) -> bool {
        let mut s = self.stage();
        if *s != Stage::Asked {
            return false;
        }
        *s = Stage::Done;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_the_page_once_then_lets_it_close() {
        let c = Closing::default();
        assert_eq!(c.request(), Hold::Ask);
        // Closed again (or quit) while the page is writing: still held, not asked twice.
        assert_eq!(c.request(), Hold::Wait);
        assert!(c.finish());
        // The page and the wait both say done: the app closes once.
        assert!(!c.finish());
        assert_eq!(c.request(), Hold::Go);
    }

    #[test]
    fn the_page_cannot_close_it_unasked() {
        let c = Closing::default();
        assert!(!c.finish());
        assert_eq!(c.request(), Hold::Ask);
    }

    #[test]
    fn waits_only_a_little() {
        assert!(CLOSE_WAIT <= Duration::from_secs(5));
    }
}
