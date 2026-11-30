/*
 * Rx Voice — fixed phrases for the patient page. Works in Node and the browser (window.RxTranslations).
 * Doctor's free-text notes are NEVER translated; they are shown in the original words.
 * "{n}" is replaced with a number.
 *
 * Hindi and Kannada strings should be checked by a native speaker before real use.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RxTranslations = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANGS = {
    en: { label: 'English', speechLang: 'en-IN' },
    hi: { label: 'हिन्दी', speechLang: 'hi-IN' },
    kn: { label: 'ಕನ್ನಡ', speechLang: 'kn-IN' },
  };

  const T = {
    en: {
      yourPrescription: 'Your prescription',
      forPatient: 'For {name}',
      medicine: 'Medicine {n}',
      morning: 'Morning',
      afternoon: 'Afternoon',
      night: 'Night',
      beforeFood: 'Before food',
      afterFood: 'After food',
      anyTimeFood: 'With or without food',
      days: '{n} days',
      oneDay: '1 day',
      timesADay: '{n} times a day',
      onceADay: 'Once a day',
      onlyWhenNeeded: 'Only when needed',
      notStated: 'Not stated',
      notes: 'Notes',
      followUp: 'Follow-up',
      doctorNoteOriginal: "Doctor's note (original)",
      play: 'Play',
      stop: 'Stop',
      changeLanguage: 'Change language',
      audioUnavailable: "Audio isn't available for this language on this device",
      onlyWhatDoctorWrote: 'This page shows only what your doctor wrote.',
    },
    hi: {
      yourPrescription: 'आपका पर्चा',
      forPatient: '{name} के लिए',
      medicine: 'दवा {n}',
      morning: 'सुबह',
      afternoon: 'दोपहर',
      night: 'रात',
      beforeFood: 'खाने से पहले',
      afterFood: 'खाने के बाद',
      anyTimeFood: 'खाने से पहले या बाद, कभी भी',
      days: '{n} दिन',
      oneDay: '1 दिन',
      timesADay: 'दिन में {n} बार',
      onceADay: 'दिन में 1 बार',
      onlyWhenNeeded: 'सिर्फ़ ज़रूरत होने पर',
      notStated: 'नहीं बताया गया',
      notes: 'नोट्स',
      followUp: 'दोबारा दिखाने आएँ',
      doctorNoteOriginal: 'डॉक्टर का नोट (मूल)',
      play: 'सुनें',
      stop: 'रोकें',
      changeLanguage: 'भाषा बदलें',
      audioUnavailable: 'इस डिवाइस पर इस भाषा में आवाज़ उपलब्ध नहीं है',
      onlyWhatDoctorWrote: 'इस पेज पर सिर्फ़ वही है जो आपके डॉक्टर ने लिखा है।',
    },
    kn: {
      yourPrescription: 'ನಿಮ್ಮ ಔಷಧ ಚೀಟಿ',
      forPatient: '{name} ಅವರಿಗೆ',
      medicine: 'ಔಷಧ {n}',
      morning: 'ಬೆಳಿಗ್ಗೆ',
      afternoon: 'ಮಧ್ಯಾಹ್ನ',
      night: 'ರಾತ್ರಿ',
      beforeFood: 'ಊಟದ ಮೊದಲು',
      afterFood: 'ಊಟದ ನಂತರ',
      anyTimeFood: 'ಊಟದ ಮೊದಲು ಅಥವಾ ನಂತರ, ಯಾವಾಗ ಬೇಕಾದರೂ',
      days: '{n} ದಿನಗಳು',
      oneDay: '1 ದಿನ',
      timesADay: 'ದಿನಕ್ಕೆ {n} ಬಾರಿ',
      onceADay: 'ದಿನಕ್ಕೆ 1 ಬಾರಿ',
      onlyWhenNeeded: 'ಅಗತ್ಯವಿದ್ದಾಗ ಮಾತ್ರ',
      notStated: 'ತಿಳಿಸಿಲ್ಲ',
      notes: 'ಟಿಪ್ಪಣಿಗಳು',
      followUp: 'ಮತ್ತೆ ತೋರಿಸಲು ಬನ್ನಿ',
      doctorNoteOriginal: 'ವೈದ್ಯರ ಟಿಪ್ಪಣಿ (ಮೂಲ)',
      play: 'ಕೇಳಿ',
      stop: 'ನಿಲ್ಲಿಸಿ',
      changeLanguage: 'ಭಾಷೆ ಬದಲಿಸಿ',
      audioUnavailable: 'ಈ ಸಾಧನದಲ್ಲಿ ಈ ಭಾಷೆಗೆ ಆಡಿಯೋ ಲಭ್ಯವಿಲ್ಲ',
      onlyWhatDoctorWrote: 'ಈ ಪುಟದಲ್ಲಿ ನಿಮ್ಮ ವೈದ್ಯರು ಬರೆದದ್ದು ಮಾತ್ರ ಇದೆ.',
    },
  };

  /** t('hi', 'days', {n: 5}) -> "5 दिन". Falls back to English. */
  function t(lang, key, vars) {
    const table = T[lang] || T.en;
    let s = key in table ? table[key] : T.en[key];
    if (s == null) return key;
    if (vars) Object.keys(vars).forEach((k) => { s = s.split('{' + k + '}').join(String(vars[k])); });
    return s;
  }

  return { LANGS, T, t };
});
