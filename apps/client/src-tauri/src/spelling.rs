//! Spelling suggestions for the note's right-click menu, from the spell checker built into Windows
//! (the web view draws the red underlines but doesn't tell the page which words they're under).

/// What to suggest for `word`; `None` if it's spelled correctly or Windows has no dictionary for it.
/// Async: the first call starts Windows' spelling service, which must not hold up the main thread.
#[tauri::command(async)]
pub fn spell_suggest(word: String) -> Result<Option<Vec<String>>, String> {
    #[cfg(windows)]
    {
        win::suggest(&word).map_err(|e| e.to_string())
    }

    #[cfg(not(windows))]
    {
        let _ = word;

        Ok(None)
    }
}

#[cfg(windows)]
mod win {
    use ::windows::System::UserProfile::GlobalizationPreferences;
    use ::windows::Win32::Globalization::{
        ISpellChecker, ISpellCheckerFactory, SpellCheckerFactory,
    };
    use ::windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
    };
    use ::windows::core::{HSTRING, PWSTR, Result};

    const MAX_SUGGESTIONS: usize = 5;

    fn is_arabic(word: &str) -> bool {
        word.chars().any(|c| ('\u{0600}'..='\u{06FF}').contains(&c))
    }

    /// Checks the word in the user's Windows languages. One that accepts it is enough (color/colour).
    pub fn suggest(word: &str) -> Result<Option<Vec<String>>> {
        let mut suggestions: Option<Vec<String>> = None;

        unsafe {
            // Commands run on a thread pool; S_FALSE if this thread is already set up.
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

            let factory: ISpellCheckerFactory =
                CoCreateInstance(&SpellCheckerFactory, None, CLSCTX_INPROC_SERVER)?;

            for language in GlobalizationPreferences::Languages()? {
                // An English dictionary has nothing to say about an Arabic word, and the reverse.
                let arabic = language.to_string().starts_with("ar");

                if arabic != is_arabic(word) || !factory.IsSupported(&language)?.as_bool() {
                    continue;
                }

                let checker = factory.CreateSpellChecker(&language)?;

                if is_correct(&checker, word)? {
                    return Ok(None);
                }

                let list = suggestions.get_or_insert_default();

                for s in suggestions_from(&checker, word)? {
                    if !list.contains(&s) {
                        list.push(s);
                    }
                }
            }
        }

        if let Some(list) = &mut suggestions {
            list.truncate(MAX_SUGGESTIONS);
        }

        Ok(suggestions)
    }

    unsafe fn is_correct(checker: &ISpellChecker, word: &str) -> Result<bool> {
        let mut error = None;

        unsafe {
            checker.Check(&HSTRING::from(word))?.Next(&mut error).ok()?;
        }

        Ok(error.is_none())
    }

    unsafe fn suggestions_from(checker: &ISpellChecker, word: &str) -> Result<Vec<String>> {
        let mut list = Vec::new();

        unsafe {
            let found = checker.Suggest(&HSTRING::from(word))?;

            loop {
                let mut item = [PWSTR::null()];

                let mut count = 0;

                found.Next(&mut item, Some(&mut count)).ok()?;

                if count == 0 {
                    return Ok(list);
                }

                list.push(item[0].to_string().unwrap_or_default());

                CoTaskMemFree(Some(item[0].as_ptr().cast()));
            }
        }
    }

    /// Needs Windows' English dictionary, so it only runs when asked: `cargo test -- --ignored`.
    #[cfg(test)]
    mod probe {
        use super::suggest;

        #[test]
        #[ignore]
        fn suggests_for_misspelled_words_only() {
            for (wrong, right) in [("recieve", "receive"), ("teh", "the")] {
                let list = suggest(wrong).unwrap().unwrap();

                assert!(list.iter().any(|s| s == right), "{wrong}: {list:?}");
            }

            assert_eq!(suggest("receive").unwrap(), None);

            // Depends on whether the Arabic dictionary is installed; it must just not fail.
            println!("{:?}", suggest("مدرسةة").unwrap());

            println!("{:?}", suggest("المدرسة").unwrap());
        }
    }
}
