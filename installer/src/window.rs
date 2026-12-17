//! The installer's window: no Windows frame, rounded corners, the page (ui/index.html) in a
//! WebView2. Two sizes: the full installer (560 x 640, with a shadow, shown once the page says it
//! is drawn, so it never flashes white), and the compact one an update shows (320 x 360, the
//! app's splash in the same place, shown at once on the splash's background so the hand-off is
//! seamless).
use std::path::PathBuf;

use serde_json::{Value, json};
use tao::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use tao::monitor::MonitorHandle;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::platform::run_return::EventLoopExtRunReturn;
use tao::platform::windows::{IconExtWindows, MonitorHandleExtWindows, WindowBuilderExtWindows, WindowExtWindows};
use tao::window::{Icon, WindowBuilder};
use wry::{WebContext, WebViewBuilder};

use crate::system;

const PAGE: &str = include_str!(concat!(env!("OUT_DIR"), "/index.html"));
/// void-900, the app's and the splash's background.
const BACKGROUND: (u8, u8, u8, u8) = (10, 12, 20, 255);

pub enum Message {
    Js(String),
    FromPage(Value),
    Show,
    Close,
}

/// Talks to the window from any thread.
#[derive(Clone)]
pub struct Handle {
    proxy: EventLoopProxy<Message>,
}

impl Handle {
    /// Sends an object to the page: reliquary.receive({...}).
    pub fn send(&self, v: Value) {
        let _ = self.proxy.send_event(Message::Js(format!("window.reliquary&&reliquary.receive({v})")));
    }
    pub fn close(&self) {
        let _ = self.proxy.send_event(Message::Close);
    }
}

pub struct Options {
    pub compact: bool,
    /// window.INIT on the page: mode, language, version, folder...
    pub init: Value,
    /// The WebView2 data folder, in %TEMP% and deleted after: nothing is left in the install.
    pub web_data: PathBuf,
}

/// The middle of the monitor's work area (the screen less the taskbar), as Tauri computes it.
fn centered(m: &MonitorHandle, size: PhysicalSize<u32>) -> PhysicalPosition<i32> {
    let (x, y, w, h) = system::work_area(m.hmonitor()).unwrap_or_else(|| {
        let (p, s) = (m.position(), m.size());
        (p.x, p.y, s.width as i32, s.height as i32)
    });
    PhysicalPosition::new((w - size.width as i32) / 2 + x, (h - size.height as i32) / 2 + y)
}

/// Opens the window and runs until it closes. `on_message` gets what the page sends
/// (window.ipc.postMessage) apart from what the window handles itself (drag, minimize, the
/// folder picker).
pub fn run<F>(opts: Options, mut on_message: F) -> Result<(), String>
where
    F: FnMut(Value, &Handle) + 'static,
{
    let mut event_loop = EventLoopBuilder::<Message>::with_user_event().build();
    let handle = Handle { proxy: event_loop.create_proxy() };
    let icon = Icon::from_resource(1, None).ok();
    let (w, h) = if opts.compact { (320.0, 360.0) } else { (560.0, 640.0) };
    let primary = event_loop.primary_monitor();
    let mut builder = WindowBuilder::new();
    if opts.compact {
        // Placed as it is created, exactly as Tauri places the splash (center() in
        // tauri-runtime-wry): the primary monitor's work area, the inner size, no shadow.
        if let Some(m) = &primary {
            let size: PhysicalSize<u32> = LogicalSize::new(w, h).to_physical(m.scale_factor());
            builder = builder.with_position(centered(m, size));
        }
    }
    let window = builder
        .with_title("Reliquary")
        .with_inner_size(LogicalSize::new(w, h))
        .with_resizable(false)
        .with_decorations(false)
        // The compact window has no shadow, so no invisible border: it sits exactly where the
        // splash was.
        .with_undecorated_shadow(!opts.compact)
        .with_visible(false)
        .with_window_icon(icon.clone())
        .with_taskbar_icon(icon)
        .build(&event_loop)
        .map_err(|e| e.to_string())?;
    system::round_corners(window.hwnd());
    if !opts.compact {
        // The shadow is part of the outer size: centering that keeps the visible window centered.
        if let Some(m) = window.current_monitor().or(primary) {
            window.set_outer_position(centered(&m, window.outer_size()));
        }
    }

    let _ = std::fs::create_dir_all(&opts.web_data);
    let mut context = WebContext::new(Some(opts.web_data.clone()));
    let proxy = event_loop.create_proxy();
    let webview = WebViewBuilder::new_with_web_context(&mut context)
        .with_html(PAGE)
        .with_initialization_script(format!("window.INIT = {};", opts.init))
        .with_background_color(BACKGROUND)
        .with_devtools(cfg!(debug_assertions))
        .with_hotkeys_zoom(false)
        .with_accept_first_mouse(true)
        .with_ipc_handler(move |req| {
            if let Ok(v) = serde_json::from_str::<Value>(req.body()) {
                let _ = proxy.send_event(Message::FromPage(v));
            }
        })
        // The page never leaves itself; links open in the browser through the backend.
        .with_navigation_handler(|url| url.starts_with("about:") || url.starts_with("data:") || url.starts_with("http://wry"))
        .build(&window)
        .map_err(|e| e.to_string())?;

    let mut shown = false;
    if opts.compact {
        window.set_visible(true);
        shown = true;
    } else {
        // In case the page never says it is drawn.
        let p = event_loop.create_proxy();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(3));
            let _ = p.send_event(Message::Show);
        });
    }

    event_loop.run_return(|event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(Message::Js(js)) => {
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(Message::Show) => {
                if !shown {
                    shown = true;
                    window.set_visible(true);
                    window.set_focus();
                }
            }
            Event::UserEvent(Message::FromPage(v)) => match v.get("t").and_then(Value::as_str).unwrap_or("") {
                "ready" => {
                    if !shown {
                        shown = true;
                        window.set_visible(true);
                        window.set_focus();
                    }
                    on_message(v, &handle);
                }
                "drag" => {
                    let _ = window.drag_window();
                }
                "minimize" => window.set_minimized(true),
                "pick_folder" => {
                    // Modal over the window: its message loop belongs to the dialog meanwhile.
                    let mut dialog = rfd::FileDialog::new().set_parent(&window);
                    if let Some(t) = v.get("title").and_then(Value::as_str) {
                        dialog = dialog.set_title(t);
                    }
                    if let Some(start) = v.get("start").and_then(Value::as_str) {
                        let mut p = PathBuf::from(start);
                        while !p.exists() && p.pop() {}
                        if p.exists() {
                            dialog = dialog.set_directory(p);
                        }
                    }
                    match dialog.pick_folder() {
                        Some(p) => on_message(json!({"t": "folder_picked", "folder": p}), &handle),
                        None => handle.send(json!({"t": "folder_cancelled"})),
                    }
                }
                _ => on_message(v, &handle),
            },
            Event::UserEvent(Message::Close) => {
                // Hidden first: a page torn down while shown flashes black.
                window.set_visible(false);
                *flow = ControlFlow::Exit;
            }
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                // Alt+F4: the page decides (not in the middle of installing).
                on_message(json!({"t": "close"}), &handle);
            }
            _ => {}
        }
    });
    drop(webview);
    drop(window);
    Ok(())
}
