//! Magnetic note windows, like Simple Sticky Notes: while a note is dragged, Windows asks where to
//! put it (WM_MOVING) and we pull it onto a nearby screen edge or another note's edge.

/// How close (logical px) a note has to come to an edge to stick to it.
const GAP: i32 = 12;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// The candidate nearest to `from`, if it's within `gap`.
fn nearest(from: i32, candidates: &[i32], gap: i32) -> i32 {
    candidates
        .iter()
        .copied()
        .filter(|c| (c - from).abs() <= gap)
        .min_by_key(|c| (c - from).abs())
        .unwrap_or(from)
}

fn overlaps(a0: i32, a1: i32, b0: i32, b1: i32, gap: i32) -> bool {
    a0 < b1 + gap && b0 < a1 + gap
}

/// Where a note at `r` should go: onto the screen's edges (`area`) or against another note's
/// edges (`others`), when it's within `gap` pixels of one.
pub fn snap(r: Rect, area: Rect, others: &[Rect], gap: i32) -> (i32, i32) {
    let mut xs = vec![area.x, area.x + area.width - r.width];

    let mut ys = vec![area.y, area.y + area.height - r.height];

    for o in others {
        // Side by side: touch its left or right side, or line up with its left or right edge.
        if overlaps(r.y, r.y + r.height, o.y, o.y + o.height, gap) {
            xs.extend([o.x + o.width, o.x - r.width, o.x, o.x + o.width - r.width]);
        }

        if overlaps(r.x, r.x + r.width, o.x, o.x + o.width, gap) {
            ys.extend([o.y + o.height, o.y - r.height, o.y, o.y + o.height - r.height]);
        }
    }

    (nearest(r.x, &xs, gap), nearest(r.y, &ys, gap))
}

#[cfg(windows)]
pub use win::attach;

/// The Win32 calls, declared by hand: the few functions needed don't justify a new crate.
#[cfg(windows)]
mod win {
    use super::{snap, Rect, GAP};
    use std::sync::Mutex;

    type Hwnd = isize;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct WinRect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct MonitorInfo {
        size: u32,
        monitor: WinRect,
        work: WinRect,
        flags: u32,
    }

    type SubclassProc = unsafe extern "system" fn(Hwnd, u32, usize, isize, usize, usize) -> isize;

    #[link(name = "comctl32")]
    unsafe extern "system" {
        fn SetWindowSubclass(hwnd: Hwnd, proc: SubclassProc, id: usize, data: usize) -> i32;
        fn DefSubclassProc(hwnd: Hwnd, msg: u32, wparam: usize, lparam: isize) -> isize;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetWindowRect(hwnd: Hwnd, rect: *mut WinRect) -> i32;
        fn IsWindowVisible(hwnd: Hwnd) -> i32;
        fn MonitorFromRect(rect: *const WinRect, flags: u32) -> isize;
        fn GetMonitorInfoW(monitor: isize, info: *mut MonitorInfo) -> i32;
        fn GetDpiForWindow(hwnd: Hwnd) -> u32;
    }

    const WM_MOVING: u32 = 0x0216;

    const WM_NCDESTROY: u32 = 0x0082;

    const MONITOR_DEFAULTTONEAREST: u32 = 2;

    /// Every live note window, so a dragged note can line up with the others.
    static NOTES: Mutex<Vec<Hwnd>> = Mutex::new(Vec::new());

    fn rect(r: WinRect) -> Rect {
        Rect {
            x: r.left,
            y: r.top,
            width: r.right - r.left,
            height: r.bottom - r.top,
        }
    }

    unsafe extern "system" fn proc(
        hwnd: Hwnd,
        msg: u32,
        wparam: usize,
        lparam: isize,
        _id: usize,
        _data: usize,
    ) -> isize {
        if msg == WM_NCDESTROY
            && let Ok(mut notes) = NOTES.lock()
        {
            notes.retain(|&h| h != hwnd);
        }

        if msg == WM_MOVING && lparam != 0 {
            // SAFETY: for WM_MOVING, lparam points to the proposed window rectangle (screen px).
            let proposed = unsafe { &mut *(lparam as *mut WinRect) };

            let mut info = MonitorInfo {
                size: size_of::<MonitorInfo>() as u32,
                ..Default::default()
            };

            // SAFETY: plain Win32 calls with valid pointers to locals.
            let monitor = unsafe { MonitorFromRect(proposed, MONITOR_DEFAULTTONEAREST) };

            if unsafe { GetMonitorInfoW(monitor, &mut info) } != 0 {
                let others: Vec<Rect> = NOTES
                    .lock()
                    .map(|notes| notes.clone())
                    .unwrap_or_default()
                    .into_iter()
                    .filter(|&h| h != hwnd && unsafe { IsWindowVisible(h) } != 0)
                    .filter_map(|h| {
                        let mut r = WinRect::default();

                        (unsafe { GetWindowRect(h, &mut r) } != 0).then(|| rect(r))
                    })
                    .collect();

                let gap = GAP * unsafe { GetDpiForWindow(hwnd) }.max(96) as i32 / 96;

                let r = rect(*proposed);

                let (x, y) = snap(r, rect(info.work), &others, gap);

                *proposed = WinRect {
                    left: x,
                    top: y,
                    right: x + r.width,
                    bottom: y + r.height,
                };

                return 1;
            }
        }

        // SAFETY: hands every other message to the window's own procedure.
        unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
    }

    /// Makes a note window magnetic. Must run on the thread that owns the window.
    pub fn attach(hwnd: Hwnd) {
        // SAFETY: hwnd is a live window owned by this thread; `proc` matches SUBCLASSPROC.
        if unsafe { SetWindowSubclass(hwnd, proc, 1, 0) } != 0
            && let Ok(mut notes) = NOTES.lock()
        {
            notes.push(hwnd);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect {
        x: 0,
        y: 0,
        width: 1000,
        height: 800,
    };

    fn note(x: i32, y: i32) -> Rect {
        Rect {
            x,
            y,
            width: 200,
            height: 150,
        }
    }

    #[test]
    fn snaps_to_the_screen_edges_when_close() {
        assert_eq!(snap(note(8, 795 - 150), SCREEN, &[], 12), (0, 650));

        assert_eq!(snap(note(1000 - 200 - 5, 300), SCREEN, &[], 12), (800, 300));
    }

    #[test]
    fn leaves_a_note_alone_when_nothing_is_near() {
        assert_eq!(snap(note(300, 300), SCREEN, &[], 12), (300, 300));
    }

    #[test]
    fn puts_a_note_against_a_neighbours_side_and_lines_up_its_top() {
        assert_eq!(snap(note(509, 205), SCREEN, &[note(300, 200)], 12), (500, 200));
    }

    #[test]
    fn ignores_notes_far_away_in_the_other_direction() {
        assert_eq!(snap(note(509, 600), SCREEN, &[note(300, 100)], 12), (509, 600));
    }

    #[test]
    fn picks_the_nearest_edge() {
        assert_eq!(
            snap(note(504, 300), SCREEN, &[note(300, 300), note(706, 300)], 12),
            (506, 300)
        );
    }
}
