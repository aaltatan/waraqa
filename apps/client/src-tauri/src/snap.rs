//! Magnetic note windows, like Simple Sticky Notes: while a note is dragged, Windows asks where to
//! put it (WM_MOVING) and we pull it onto a nearby screen edge or another note's edge. Resizing
//! (WM_SIZING) does the same for the border being dragged. Double-clicking a border fits the note to
//! its text. The resize borders are moved onto the note's visible border, inside its shadow margin.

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

/// `start` with the `edges` being dragged moved by the mouse's way (`dx`, `dy`), no smaller than `min`.
pub fn drag_edges(start: Rect, (dx, dy): (i32, i32), edges: Edges, min: (i32, i32)) -> Rect {
    let mut r = start;

    if edges.right {
        r.width = (start.width + dx).max(min.0);
    }

    if edges.bottom {
        r.height = (start.height + dy).max(min.1);
    }

    if edges.left {
        r.width = (start.width - dx).max(min.0);

        r.x = start.x + start.width - r.width;
    }

    if edges.top {
        r.height = (start.height - dy).max(min.1);

        r.y = start.y + start.height - r.height;
    }

    r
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

/// Which sizes (width, height) a double-click on a border fits to the text, from its HT* hit-test
/// code: the left and right borders the width, the top and bottom ones the height, a corner both.
pub fn fit_axes(hit: usize) -> Option<(bool, bool)> {
    match hit {
        10 | 11 => Some((true, false)),
        12 | 15 => Some((false, true)),
        13 | 14 | 16 | 17 => Some((true, true)),
        _ => None,
    }
}

/// How far (logical px) the resize border reaches on each side of the note's visible border.
const GRIP: i32 = 5;

/// The HT* hit-test code of the resize border at a point of a window of this size. The border is the
/// strip from `outer` to `inner` px inside the window's edges; None beside it.
pub fn border_hit(x: i32, y: i32, width: i32, height: i32, outer: i32, inner: i32) -> Option<usize> {
    if x < outer || y < outer || x >= width - outer || y >= height - outer {
        return None;
    }

    let (left, right) = (x < inner, x >= width - inner);

    let (top, bottom) = (y < inner, y >= height - inner);

    match (left, right, top, bottom) {
        (true, _, true, _) => Some(13),
        (_, true, true, _) => Some(14),
        (true, _, _, true) => Some(16),
        (_, true, _, true) => Some(17),
        (true, ..) => Some(10),
        (_, true, ..) => Some(11),
        (_, _, true, _) => Some(12),
        (.., true) => Some(15),
        _ => None,
    }
}

#[cfg(windows)]
pub use win::attach;

/// The Win32 calls, declared by hand: the few functions needed don't justify a new crate.
#[cfg(windows)]
mod win {
    use super::{border_hit, drag_edges, fit_axes, grow, snap, snap_edges, Edges, Rect, GAP, GRIP};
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

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Point {
        x: i32,
        y: i32,
    }

    /// The mouse, the window and its dpi when a move or resize began.
    #[derive(Clone, Copy)]
    struct Start {
        mouse: Point,
        window: Rect,
        dpi: i32,
    }

    type SubclassProc = unsafe extern "system" fn(Hwnd, u32, usize, isize, usize, usize) -> isize;

    #[link(name = "comctl32")]
    unsafe extern "system" {
        fn SetWindowSubclass(hwnd: Hwnd, proc: SubclassProc, id: usize, data: usize) -> i32;
        fn DefSubclassProc(hwnd: Hwnd, msg: u32, wparam: usize, lparam: isize) -> isize;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetCursorPos(point: *mut Point) -> i32;
        fn GetWindowRect(hwnd: Hwnd, rect: *mut WinRect) -> i32;
        fn IsWindowVisible(hwnd: Hwnd) -> i32;
        fn MonitorFromRect(rect: *const WinRect, flags: u32) -> isize;
        fn GetMonitorInfoW(monitor: isize, info: *mut MonitorInfo) -> i32;
        fn GetDpiForWindow(hwnd: Hwnd) -> u32;
        fn GetParent(hwnd: Hwnd) -> Hwnd;
        fn FindWindowExW(parent: Hwnd, after: Hwnd, class: *const u16, title: *const u16) -> Hwnd;
        fn PostMessageW(hwnd: Hwnd, msg: u32, wparam: usize, lparam: isize) -> i32;
        fn SetWindowRgn(hwnd: Hwnd, region: isize, redraw: i32) -> i32;
    }

    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> isize;
        fn CombineRgn(to: isize, a: isize, b: isize, mode: i32) -> i32;
        fn DeleteObject(object: isize) -> i32;
    }

    /// Called with (fit width, fit height) when a border is double-clicked.
    type OnFit = Box<dyn Fn(bool, bool) + Send>;

    const WM_MOVING: u32 = 0x0216;

    const WM_SIZING: u32 = 0x0214;

    const WM_ENTERSIZEMOVE: u32 = 0x0231;

    const WM_NCDESTROY: u32 = 0x0082;

    const WM_SIZE: u32 = 0x0005;

    const WM_NCHITTEST: u32 = 0x0084;

    const WM_NCLBUTTONDOWN: u32 = 0x00A1;

    const WM_NCLBUTTONDBLCLK: u32 = 0x00A3;

    const HTTRANSPARENT: isize = -1;

    const RGN_DIFF: i32 = 4;

    const MONITOR_DEFAULTTONEAREST: u32 = 2;

    /// Every live note window, so a dragged note can line up with the others.
    static NOTES: Mutex<Vec<Hwnd>> = Mutex::new(Vec::new());

    /// The move or resize in progress (the user can only do one at a time).
    static START: Mutex<Option<Start>> = Mutex::new(None);

    fn rect(r: WinRect) -> Rect {
        Rect {
            x: r.left,
            y: r.top,
            width: r.right - r.left,
            height: r.bottom - r.top,
        }
    }

    /// The shadow margin around a note, in physical px.
    fn margin(hwnd: Hwnd) -> i32 {
        // SAFETY: a plain Win32 call; returns 0 for a dead window.
        let dpi = unsafe { GetDpiForWindow(hwnd) }.max(96);

        (crate::windows::SHADOW * dpi as f64 / 96.0).round() as i32
    }

    /// Where the resize border starts and ends, in physical px from the window's edges.
    fn strip(hwnd: Hwnd) -> (i32, i32) {
        // SAFETY: a plain Win32 call; returns 0 for a dead window.
        let grip = GRIP * unsafe { GetDpiForWindow(hwnd) }.max(96) as i32 / 96;

        (margin(hwnd) - grip, margin(hwnd) + grip)
    }

    /// Tauri puts the borders at the window's edges, out in the shadow: cut them to the note's own border.
    /// Runs after each resize, since Tauri cuts them again then (and makes the border window anew each
    /// time the note becomes resizable, after a roll-up).
    fn place_borders(hwnd: Hwnd) {
        let class: Vec<u16> = "TAURI_DRAG_RESIZE_BORDERS\0".encode_utf16().collect();

        // SAFETY: plain Win32 calls with valid pointers; SetWindowRgn takes over the region if it succeeds.
        unsafe {
            let borders = FindWindowExW(hwnd, 0, class.as_ptr(), std::ptr::null());

            let mut r = WinRect::default();

            if borders == 0 || GetWindowRect(hwnd, &mut r) == 0 {
                return;
            }

            SetWindowSubclass(borders, border_proc, 1, 0);

            let Rect { width, height, .. } = rect(r);

            let (outer, inner) = strip(hwnd);

            let region = CreateRectRgn(outer, outer, width - outer, height - outer);

            let hole = CreateRectRgn(inner, inner, width - inner, height - inner);

            CombineRgn(region, region, hole, RGN_DIFF);

            DeleteObject(hole);

            if SetWindowRgn(borders, region, 1) == 0 {
                DeleteObject(region);
            }
        }
    }

    /// A frameless window's borders are a child window Tauri lays over the page. It looks for them at
    /// the window's edges and ignores double-clicks, so this finds the border itself and passes the
    /// clicks on to the note window.
    unsafe extern "system" fn border_proc(
        hwnd: Hwnd,
        msg: u32,
        wparam: usize,
        lparam: isize,
        _id: usize,
        _data: usize,
    ) -> isize {
        if msg == WM_NCHITTEST {
            let mut r = WinRect::default();

            // SAFETY: a plain Win32 call with a valid pointer to a local.
            unsafe { GetWindowRect(hwnd, &mut r) };

            // lparam holds the mouse position (screen px) as two signed 16-bit numbers.
            let (x, y) = (lparam as i16 as i32, (lparam >> 16) as i16 as i32);

            let Rect { width, height, .. } = rect(r);

            let (outer, inner) = strip(hwnd);

            return border_hit(x - r.left, y - r.top, width, height, outer, inner)
                .map_or(HTTRANSPARENT, |hit| hit as isize);
        }

        if (msg == WM_NCLBUTTONDOWN || msg == WM_NCLBUTTONDBLCLK) && fit_axes(wparam).is_some() {
            // SAFETY: plain Win32 calls on a live window.
            unsafe { PostMessageW(GetParent(hwnd), msg, wparam, lparam) };

            return 0;
        }

        // SAFETY: hands every other message to the window's own procedure.
        unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
    }

    unsafe extern "system" fn proc(
        hwnd: Hwnd,
        msg: u32,
        wparam: usize,
        lparam: isize,
        _id: usize,
        data: usize,
    ) -> isize {
        if msg == WM_NCDESTROY {
            if let Ok(mut notes) = NOTES.lock() {
                notes.retain(|&h| h != hwnd);
            }

            // SAFETY: `data` is the box `attach` leaked; this is the window's last message.
            drop(unsafe { Box::from_raw(data as *mut OnFit) });
        }

        if msg == WM_SIZE {
            // SAFETY: lets Tauri resize its border window first.
            let result = unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) };

            place_borders(hwnd);

            return result;
        }

        if msg == WM_NCLBUTTONDBLCLK
            && let Some((width, height)) = fit_axes(wparam)
        {
            // SAFETY: `data` is the box `attach` leaked, alive until WM_NCDESTROY.
            let on_fit = unsafe { &*(data as *const OnFit) };

            on_fit(width, height);

            return 0;
        }

        if msg == WM_ENTERSIZEMOVE {
            let (mut mouse, mut r) = (Point::default(), WinRect::default());

            // SAFETY: plain Win32 calls with valid pointers to locals.
            let ok = unsafe { GetCursorPos(&mut mouse) != 0 && GetWindowRect(hwnd, &mut r) != 0 };

            if let Ok(mut start) = START.lock() {
                *start = ok.then(|| Start {
                    mouse,
                    window: rect(r),
                    // SAFETY: a plain Win32 call; returns 0 for a dead window.
                    dpi: unsafe { GetDpiForWindow(hwnd) }.max(96) as i32,
                });
            }
        }

        if (msg == WM_MOVING || msg == WM_SIZING) && lparam != 0 {
            // SAFETY: for WM_MOVING and WM_SIZING, lparam points to the proposed window rectangle (screen px).
            let proposed = unsafe { &mut *(lparam as *mut WinRect) };

            // SAFETY: a plain Win32 call; returns 0 for a dead window.
            let dpi = unsafe { GetDpiForWindow(hwnd) }.max(96) as i32;

            // wparam is the WMSZ_* code of the border being dragged.
            let edges = Edges {
                left: matches!(wparam, 1 | 4 | 7),
                right: matches!(wparam, 2 | 5 | 8),
                top: matches!(wparam, 3..=5),
                bottom: matches!(wparam, 6..=8),
            };

            // Windows proposes a step from where the last snap put the window, so a slow drag would
            // never get out of the gap: follow the mouse from where the drag began instead.
            let mut mouse = Point::default();

            // SAFETY: a plain Win32 call with a valid pointer to a local.
            let has_mouse = unsafe { GetCursorPos(&mut mouse) } != 0;

            if has_mouse && let Some(start) = START.lock().ok().and_then(|s| *s) {
                let r = if msg == WM_SIZING {
                    let min = |size: f64| (size * dpi as f64 / 96.0).round() as i32 + 2 * margin(hwnd);

                    let way = (mouse.x - start.mouse.x, mouse.y - start.mouse.y);

                    drag_edges(start.window, way, edges, (min(crate::windows::MIN_W), min(crate::windows::MIN_H)))
                } else {
                    // The note is held at the same spot, also on a monitor with another scale.
                    Rect {
                        x: mouse.x - (start.mouse.x - start.window.x) * dpi / start.dpi,
                        y: mouse.y - (start.mouse.y - start.window.y) * dpi / start.dpi,
                        ..rect(*proposed)
                    }
                };

                *proposed = WinRect {
                    left: r.x,
                    top: r.y,
                    right: r.x + r.width,
                    bottom: r.y + r.height,
                };
            }

            let mut info = MonitorInfo {
                size: size_of::<MonitorInfo>() as u32,
                ..Default::default()
            };

            // SAFETY: plain Win32 calls with valid pointers to locals.
            let monitor = unsafe { MonitorFromRect(proposed, MONITOR_DEFAULTTONEAREST) };

            if unsafe { GetMonitorInfoW(monitor, &mut info) } != 0 {
                let margin = margin(hwnd);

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

    /// Makes a note window magnetic, and reports double-clicks on its borders to `on_fit`.
    /// Must run on the thread that owns the window.
    pub fn attach(hwnd: Hwnd, on_fit: OnFit) {
        let data = Box::into_raw(Box::new(on_fit));

        // SAFETY: hwnd is a live window owned by this thread; `proc` matches SUBCLASSPROC.
        if unsafe { SetWindowSubclass(hwnd, proc, 1, data as usize) } == 0 {
            // SAFETY: nothing else took the box.
            drop(unsafe { Box::from_raw(data) });

            return;
        }

        if let Ok(mut notes) = NOTES.lock() {
            notes.push(hwnd);
        }

        place_borders(hwnd);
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
    fn borders_fit_their_own_axis_and_corners_fit_both() {
        // HTLEFT, HTTOP, HTBOTTOMRIGHT, and HTCAPTION (not a border).
        assert_eq!(
            [10, 12, 17, 2].map(fit_axes),
            [Some((true, false)), Some((false, true)), Some((true, true)), None]
        );
    }

    #[test]
    fn the_resize_border_is_on_the_notes_own_border() {
        // A 200×150 window whose note starts 8 px in: the strip is 5 to 11 px from the edges.
        let hit = |x, y| border_hit(x, y, 200, 150, 5, 11);

        // Out in the shadow, and in the note's text.
        assert_eq!((hit(4, 75), hit(100, 145), hit(100, 75)), (None, None, None));

        assert_eq!((hit(5, 75), hit(10, 75), hit(11, 75)), (Some(10), Some(10), None));

        assert_eq!((hit(191, 75), hit(100, 8), hit(100, 141)), (Some(11), Some(12), Some(15)));

        assert_eq!(
            (hit(8, 8), hit(191, 8), hit(8, 141), hit(191, 141)),
            (Some(13), Some(14), Some(16), Some(17))
        );
    }

    #[test]
    fn a_resize_follows_the_mouse_and_stops_at_the_minimum_size() {
        let left_and_bottom = Edges {
            left: true,
            bottom: true,
            ..Default::default()
        };

        let drag = |way| drag_edges(note(300, 300), way, left_and_bottom, (160, 120));

        let rect = |x, y, width, height| Rect { x, y, width, height };

        assert_eq!(drag((-20, 13)), rect(280, 300, 220, 163));

        // Past the minimum, the edges not being dragged stay put.
        assert_eq!(drag((90, -90)), rect(340, 300, 160, 120));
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
