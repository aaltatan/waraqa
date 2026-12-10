//! The Windows taskbar jump list: right-click Waraqa's taskbar icon for New note and Find a note.
//! Each task starts Waraqa.exe with an argument. A copy already running gets it through the
//! single-instance plugin (`lib.rs`) as a `jump` event; a fresh start keeps it here until the page
//! takes it. Either way the page runs the action (app/manager/controller.ts).

use std::sync::Mutex;

/// The argument each task starts the app with, and the page action it asks for.
const TASKS: [(&str, &str); 2] = [("--new-note", "newNote"), ("--find", "search")];

/// The action this process was started for, until the page takes it.
#[derive(Default)]
pub struct Launch(pub Mutex<Option<&'static str>>);

/// The action a task's argument asks for, if any.
pub fn action(args: &[String]) -> Option<&'static str> {
    TASKS
        .iter()
        .find(|(arg, _)| args.iter().any(|a| a == arg))
        .map(|(_, action)| *action)
}

#[tauri::command]
pub fn take_launch(launch: tauri::State<Launch>) -> Option<&'static str> {
    launch.0.lock().unwrap().take()
}

/// (Re)builds the jump list with titles in the UI language; the page calls it when the language is set.
#[tauri::command]
pub fn set_jump_list(new_note: String, find: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        win::set(&[(new_note, TASKS[0].0), (find, TASKS[1].0)]).map_err(|e| e.to_string())
    }

    #[cfg(not(windows))]
    {
        let _ = (new_note, find);

        Ok(())
    }
}

#[cfg(windows)]
mod win {
    use ::windows::Win32::Foundation::E_FAIL;
    use ::windows::Win32::Storage::EnhancedStorage::PKEY_Title;
    use ::windows::Win32::System::Com::StructuredStorage::{
        PROPVARIANT, PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0,
    };
    use ::windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
    };
    use ::windows::Win32::System::Variant::VT_LPWSTR;
    use ::windows::Win32::UI::Shell::Common::{IObjectArray, IObjectCollection};
    use ::windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
    use ::windows::Win32::UI::Shell::{
        DestinationList, EnumerableObjectCollection, ICustomDestinationList, IShellLinkW,
        ShellLink,
    };
    use ::windows::core::{HSTRING, Interface, PWSTR, Result};
    use std::mem::ManuallyDrop;

    /// Replaces the jump list's tasks: (title, argument) pairs, each starting this exe.
    pub fn set(tasks: &[(String, &str)]) -> Result<()> {
        let exe = std::env::current_exe().map_err(|_| ::windows::core::Error::from(E_FAIL))?;

        let exe = HSTRING::from(exe.as_os_str());

        unsafe {
            // Already set up on the main thread (S_FALSE); needed if this runs on another one.
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);

            let list: ICustomDestinationList =
                CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;

            let mut slots = 0;

            let _removed: IObjectArray = list.BeginList(&mut slots)?;

            let collection: IObjectCollection =
                CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;

            for (title, arg) in tasks {
                let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;

                link.SetPath(&exe)?;

                link.SetArguments(&HSTRING::from(*arg))?;

                link.SetIconLocation(&exe, 0)?;

                // A task's title is its PKEY_Title, as a VT_LPWSTR; SetValue copies the string.
                let wide: Vec<u16> = title.encode_utf16().chain([0]).collect();

                // ManuallyDrop: PROPVARIANT's Drop frees the string with CoTaskMemFree, but `wide` owns it.
                let value = ManuallyDrop::new(PROPVARIANT {
                    Anonymous: PROPVARIANT_0 {
                        Anonymous: ManuallyDrop::new(PROPVARIANT_0_0 {
                            vt: VT_LPWSTR,
                            Anonymous: PROPVARIANT_0_0_0 {
                                pwszVal: PWSTR(wide.as_ptr().cast_mut()),
                            },
                            ..Default::default()
                        }),
                    },
                });

                let store: IPropertyStore = link.cast()?;

                store.SetValue(&PKEY_Title, &*value)?;

                store.Commit()?;

                collection.AddObject(&link)?;
            }

            list.AddUserTasks(&collection.cast::<IObjectArray>()?)?;

            list.CommitList()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_arguments_map_to_page_actions() {
        let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();

        assert_eq!(action(&args(&["waraqa.exe", "--new-note"])), Some("newNote"));

        assert_eq!(action(&args(&["waraqa.exe", "--find"])), Some("search"));

        assert_eq!(action(&args(&["waraqa.exe", "--autostart"])), None);
    }
}

/// Calls the real Windows API (it sets the test exe's jump list), so it only runs when asked:
/// `cargo test -- --ignored`. A wrongly freed title string crashed it with heap corruption.
#[cfg(all(test, windows))]
mod probe {
    #[test]
    #[ignore]
    fn sets_the_jump_list() {
        super::win::set(&[("New note".into(), "--new-note"), ("Find".into(), "--find")]).unwrap();
    }
}
