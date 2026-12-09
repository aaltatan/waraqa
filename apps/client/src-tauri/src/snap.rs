//! Magnetic note windows, like Simple Sticky Notes: while a note is dragged, Windows asks where to
//! put it (WM_MOVING) and we pull it onto a nearby screen edge or another note's edge. Resizing
//! (WM_SIZING) does the same for the border being dragged.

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

/// `r` grown by `m` on every side (shrunk when `m` is negative). A note window has a transparent
/// shadow margin around the note, and snapping lines up the notes, not their windows.
pub fn grow(r: Rect, m: i32) -> Rect {
    Rect {
        x: r.x - m,
        y: r.y - m,
        width: r.width + 2 * m,
        height: r.height + 2 * m,
    }
}

/// Which edges of a note the user is dragging while resizing it.
#[derive(Clone, Copy, Debug, Default)]
pub struct Edges {
    pub left: bool,
    pub top: bool,
    pub right: bool,
    pub bottom: bool,
}

/// While a note is resized, pulls only the dragged edges onto a nearby screen edge or another
/// note's edge (touching it, or lining up with it). The other edges stay where they are.
pub fn snap_edges(r: Rect, area: Rect, others: &[Rect], gap: i32, edges: Edges) -> Rect {
    let (mut x0, mut y0) = (r.x, r.y);

    let (mut x1, mut y1) = (r.x + r.width, r.y + r.height);

    let mut xs = vec![area.x, area.x + area.width];

    let mut ys = vec![area.y, area.y + area.height];

    for o in others {
        if overlaps(r.y, r.y + r.height, o.y, o.y + o.height, gap) {
            xs.extend([o.x, o.x + o.width]);
        }

        if overlaps(r.x, r.x + r.width, o.x, o.x + o.width, gap) {
            ys.extend([o.y, o.y + o.height]);
        }
    }

    if edges.left {
        x0 = nearest(x0, &xs, gap);
    }

    if edges.right {
        x1 = nearest(x1, &xs, gap);
    }

    if edges.top {
        y0 = nearest(y0, &ys, gap);
    }

    if edges.bottom {
        y1 = nearest(y1, &ys, gap);
    }

    // shortcut: a snap may shrink the note up to `gap` px below its minimum size; clamp here if that shows.
    Rect {
        x: x0,
        y: y0,
        width: x1 - x0,
        height: y1 - y0,
    }
}

#[cfg(windows)]
pub use win::attach;

/// The Win32 calls, declared by hand: the few functions needed don't justify a new crate.
#[cfg(windows)]
mod win {
    use super::{grow, snap, snap_edges, Edges, Rect, GAP};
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

    const WM_SIZING: u32 = 0x0214;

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

        if (msg == WM_MOVING || msg == WM_SIZING) && lparam != 0 {
            // SAFETY: for WM_MOVING and WM_SIZING, lparam points to the proposed window rectangle (screen px).
            let proposed = unsafe { &mut *(lparam as *mut WinRect) };

            let mut info = MonitorInfo {
                size: size_of::<MonitorInfo>() as u32,
                ..Default::default()
            };

            // SAFETY: plain Win32 calls with valid pointers to locals.
            let monitor = unsafe { MonitorFromRect(proposed, MONITOR_DEFAULTTONEAREST) };

            if unsafe { GetMonitorInfoW(monitor, &mut info) } != 0 {
                let dpi = unsafe { GetDpiForWindow(hwnd) }.max(96) as i32;

                let margin = (crate::windows::SHADOW * dpi as f64 / 96.0).round() as i32;

                let others: Vec<Rect> = NOTES
                    .lock()
                    .map(|notes| notes.clone())
                    .unwrap_or_default()
                    .into_iter()
                    .filter(|&h| h != hwnd && unsafe { IsWindowVisible(h) } != 0)
                    .filter_map(|h| {
                        let mut r = WinRect::default();

                        (unsafe { GetWindowRect(h, &mut r) } != 0).then(|| grow(rect(r), -margin))
                    })
                    .collect();

                let gap = GAP * dpi / 96;

                let r = grow(rect(*proposed), -margin);

                let snapped = if msg == WM_SIZING {
                    // wparam is the WMSZ_* code of the border being dragged.
                    let edges = Edges {
                        left: matches!(wparam, 1 | 4 | 7),
                        right: matches!(wparam, 2 | 5 | 8),
                        top: matches!(wparam, 3..=5),
                        bottom: matches!(wparam, 6..=8),
                    };

                    snap_edges(r, rect(info.work), &others, gap, edges)
                } else {
                    let (x, y) = snap(r, rect(info.work), &others, gap);

                    Rect { x, y, ..r }
                };

                let snapped = grow(snapped, margin);

                *proposed = WinRect {
                    left: snapped.x,
                    top: snapped.y,
                    right: snapped.x + snapped.width,
                    bottom: snapped.y + snapped.height,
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

    #[test]
    fn shadow_margins_are_left_out_when_lining_up() {
        // Two windows with 8 px margins: the notes inside touch when the windows overlap by 16 px.
        let window = |x, y| grow(note(x, y), 8);

        let (x, y) = snap(grow(window(509, 205), -8), SCREEN, &[grow(window(300, 200), -8)], 12);

        assert_eq!(grow(Rect { x, y, ..note(0, 0) }, 8), window(500, 200));
    }

    #[test]
    fn resizing_snaps_only_the_dragged_edges() {
        let right_and_bottom = Edges {
            right: true,
            bottom: true,
            ..Default::default()
        };

        // Right edge 8 px short of the neighbour's left side, bottom 5 px past its bottom.
        let r = Rect {
            x: 100,
            y: 200,
            width: 192,
            height: 155,
        };

        assert_eq!(
            snap_edges(r, SCREEN, &[note(300, 200)], 12, right_and_bottom),
            Rect {
                x: 100,
                y: 200,
                width: 200,
                height: 150
            }
        );

        // The same rectangle with only the left edge dragged: nothing near it, nothing changes.
        let left = Edges {
            left: true,
            ..Default::default()
        };

        assert_eq!(snap_edges(r, SCREEN, &[note(300, 200)], 12, left), r);
    }
}
