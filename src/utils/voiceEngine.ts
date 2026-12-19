import { VoiceLanguageCode, VoiceSettings } from '../types/dispatch';

export const VOICE_STORAGE_KEY = 'mr_agent_voice_settings';

export interface VoiceLanguageMeta {
  code: VoiceLanguageCode;
  label: string;
  nativeLabel: string;
  shortCode: string;
  dir: 'ltr' | 'rtl';
  fallbackLangs: string[];
  placeholders: {
    ready: string;
    listening: string;
    unsupported: string;
    manualHint: string;
  };
  phrases: {
    voiceReady: string;
    taskLoaded: string;
    taskDispatched: string;
    taskCompleted: string;
    emergencyOpened: string;
    emergencyIncoming: string;
    alertResolved: string;
    synced: string;
    testSpeech: string;
  };
  quickCommands: {
    label: string;
    text: string;
  }[];
  keywords: {
    emergency: string[];
    sync: string[];
    health: string[];
    security: string[];
    logs: string[];
  };
}

export const VOICE_LANGUAGES: VoiceLanguageMeta[] = [
  {
    code: 'en-US',
    label: 'English',
    nativeLabel: 'English',
    shortCode: 'EN',
    dir: 'ltr',
    fallbackLangs: ['en-GB', 'en-AU', 'en'],
    placeholders: {
      ready: 'Tap Listen and speak a command or task...',
      listening: 'Listening in English...',
      unsupported: 'Speech recognition is unavailable in this browser. Type a command below to test routing or speech output.',
      manualHint: 'Type text to route or read aloud in English...',
    },
    phrases: {
      voiceReady: 'Voice mode active in English.',
      taskLoaded: 'Task loaded into dispatch.',
      taskDispatched: 'Task dispatched.',
      taskCompleted: 'Task completed.',
      emergencyOpened: 'Emergency broadcast modal opened. Review and confirm before sending.',
      emergencyIncoming: 'Emergency alert received.',
      alertResolved: 'Emergency alert marked resolved.',
      synced: 'System synchronized.',
      testSpeech: 'Mr Agent voice link ready. English channel operational.',
    },
    quickCommands: [
      { label: 'Health check', text: 'Run system health check' },
      { label: 'Security scan', text: 'Run security scan' },
      { label: 'Emergency', text: 'Emergency power outage in sector' },
    ],
    keywords: {
      emergency: ['emergency', 'sos', 'urgent', 'mayday', 'alert', 'danger'],
      sync: ['sync', 'refresh', 'reload', 'update status'],
      health: ['health', 'diagnostic', 'battery', 'cpu', 'status check'],
      security: ['security', 'scan', 'audit', 'firewall', 'intrusion'],
      logs: ['log', 'logs', 'summary', 'summarize'],
    },
  },
  {
    code: 'bn-BD',
    label: 'Bangla',
    nativeLabel: 'বাংলা',
    shortCode: 'BN',
    dir: 'ltr',
    fallbackLangs: ['bn-IN', 'bn'],
    placeholders: {
      ready: 'কমান্ড বা টাস্ক বলতে Listen চাপুন...',
      listening: 'বাংলায় শোনা হচ্ছে...',
      unsupported: 'এই ব্রাউজারে ভয়েস রিকগনিশন নেই। নিচে লিখে টেস্ট বা পড়ে শোনাতে পারবেন।',
      manualHint: 'বাংলায় টাস্ক বা বার্তা লিখুন...',
    },
    phrases: {
      voiceReady: 'বাংলায় ভয়েস মোড চালু হয়েছে।',
      taskLoaded: 'টাস্ক ডিসপ্যাচে লোড করা হয়েছে।',
      taskDispatched: 'টাস্ক পাঠানো হয়েছে।',
      taskCompleted: 'টাস্ক সম্পন্ন হয়েছে।',
      emergencyOpened: 'জরুরি ব্রডকাস্ট খোলা হয়েছে। পাঠানোর আগে যাচাই করে নিশ্চিত করুন।',
      emergencyIncoming: 'জরুরি সতর্কতা এসেছে।',
      alertResolved: 'জরুরি সতর্কতা সমাধান হয়েছে।',
      synced: 'সিস্টেম সিঙ্ক হয়েছে।',
      testSpeech: 'মিস্টার এজেন্ট ভয়েস মোড প্রস্তুত। বাংলা চ্যানেল সক্রিয় আছে।',
    },
    quickCommands: [
      { label: 'হেলথ চেক', text: 'সিস্টেম হেলথ চেক করো' },
      { label: 'সিকিউরিটি স্ক্যান', text: 'সিকিউরিটি স্ক্যান চালাও' },
      { label: 'জরুরি বার্তা', text: 'জরুরি বিদ্যুৎ সংযোগ বিচ্ছিন্ন হয়েছে' },
    ],
    keywords: {
      emergency: ['জরুরি', 'বিপদ', 'সতর্কতা', 'এসওএস', 'emergency', 'alert', 'sos'],
      sync: ['সিঙ্ক', 'রিফ্রেশ', 'আপডেট', 'sync', 'refresh'],
      health: ['হেলথ', 'স্বাস্থ্য', 'ব্যাটারি', 'স্ট্যাটাস', 'health'],
      security: ['সিকিউরিটি', 'নিরাপত্তা', 'স্ক্যান', 'security'],
      logs: ['লগ', 'সারসংক্ষেপ', 'রিপোর্ট', 'log', 'logs'],
    },
  },
  {
    code: 'hi-IN',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    shortCode: 'HI',
    dir: 'ltr',
    fallbackLangs: ['hi'],
    placeholders: {
      ready: 'कमांड या टास्क बोलने के लिए Listen दबाएं...',
      listening: 'हिन्दी में सुन रहा हूँ...',
      unsupported: 'इस ब्राउज़र में वॉइस रिकग्निशन उपलब्ध नहीं है। नीचे लिखकर टेस्ट करें।',
      manualHint: 'हिन्दी में कमांड या संदेश लिखें...',
    },
    phrases: {
      voiceReady: 'हिन्दी में वॉइस मोड सक्रिय है।',
      taskLoaded: 'टास्क डिस्पैच में लोड हो गया।',
      taskDispatched: 'टास्क भेज दिया गया।',
      taskCompleted: 'टास्क पूरा हो गया।',
      emergencyOpened: 'इमरजेंसी ब्रॉडकास्ट खोला गया है। भेजने से पहले पुष्टि करें।',
      emergencyIncoming: 'आपातकालीन अलर्ट प्राप्त हुआ।',
      alertResolved: 'आपातकालीन अलर्ट हल हो गया।',
      synced: 'सिस्टम सिंक हो गया।',
      testSpeech: 'मिस्टर एजेंट वॉइस मोड तैयार है। हिन्दी चैनल सक्रिय है।',
    },
    quickCommands: [
      { label: 'हेल्थ चेक', text: 'सिस्टम हेल्थ चेक चलाएं' },
      { label: 'सुरक्षा स्कैन', text: 'सिक्योरिटी स्कैन शुरू करें' },
      { label: 'आपातकाल', text: 'आपातकाल क्षेत्र में बिजली चली गई है' },
    ],
    keywords: {
      emergency: ['आपातकाल', 'खतरा', 'अलर्ट', 'इमरजेंसी', 'मदद', 'emergency', 'alert', 'sos'],
      sync: ['सिंक', 'रिफ्रेश', 'अपडेट', 'sync', 'refresh'],
      health: ['हेल्थ', 'बैटरी', 'स्थिति', 'चेक', 'health'],
      security: ['सिक्योरिटी', 'सुरक्षा', 'स्कैन', 'security'],
      logs: ['लॉग', 'सारांश', 'रिपोर्ट', 'log', 'logs'],
    },
  },
  {
    code: 'ur-PK',
    label: 'Urdu',
    nativeLabel: 'اردو',
    shortCode: 'UR',
    dir: 'rtl',
    fallbackLangs: ['ur-IN', 'ur'],
    placeholders: {
      ready: 'کمانڈ یا ٹاسک بولنے کے لیے Listen دبائیں...',
      listening: 'اردو میں سن رہا ہوں...',
      unsupported: 'اس براؤزر میں وائس ریکگنیشن دستیاب نہیں۔ نیچے لکھ کر ٹیسٹ کریں۔',
      manualHint: 'اردو میں کمانڈ یا پیغام لکھیں...',
    },
    phrases: {
      voiceReady: 'اردو میں وائس موڈ فعال ہے۔',
      taskLoaded: 'ٹاسک ڈسپیچ میں لوڈ ہو گیا ہے۔',
      taskDispatched: 'ٹاسک بھیج دیا گیا ہے۔',
      taskCompleted: 'ٹاسک مکمل ہو گیا ہے۔',
      emergencyOpened: 'ہنگامی براڈکاسٹ کھول دیا گیا۔ بھیجنے سے پہلے تصدیق کریں۔',
      emergencyIncoming: 'ہنگامی الرٹ موصول ہوا۔',
      alertResolved: 'ہنگامی الرٹ حل ہو گیا۔',
      synced: 'سسٹم سنک ہو گیا ہے۔',
      testSpeech: 'مسٹر ایجنٹ وائس موڈ تیار ہے۔ اردو چینل فعال ہے۔',
    },
    quickCommands: [
      { label: 'ہیلتھ چیک', text: 'سسٹم ہیلتھ چیک چلائیں' },
      { label: 'سیکیورٹی اسکین', text: 'سیکیورٹی اسکین کریں' },
      { label: 'ہنگامی الرٹ', text: 'ہنگامی علاقے میں بجلی بند ہے' },
    ],
    keywords: {
      emergency: ['ہنگامی', 'خطرہ', 'الرٹ', 'مدد', 'emergency', 'alert', 'sos'],
      sync: ['سنک', 'ریفریش', 'تازہ', 'sync', 'refresh'],
      health: ['ہیلتھ', 'بیٹری', 'حالت', 'health'],
      security: ['سیکیورٹی', 'تحفظ', 'اسکین', 'security'],
      logs: ['لاگ', 'خلاصہ', 'رپورٹ', 'log', 'logs'],
    },
  },
  {
    code: 'ar-SA',
    label: 'Arabic',
    nativeLabel: 'العربية',
    shortCode: 'AR',
    dir: 'rtl',
    fallbackLangs: ['ar-EG', 'ar-AE', 'ar-LB', 'ar'],
    placeholders: {
      ready: 'اضغط Listen وتحدث بالأمر أو المهمة...',
      listening: 'جارٍ الاستماع باللغة العربية...',
      unsupported: 'التعرف على الصوت غير متاح في هذا المتصفح. اكتب الأمر بالأسفل للاختبار.',
      manualHint: 'اكتب أمرًا أو رسالة بالعربية...',
    },
    phrases: {
      voiceReady: 'تم تفعيل الوضع الصوتي باللغة العربية.',
      taskLoaded: 'تم تحميل المهمة إلى الإرسال.',
      taskDispatched: 'تم إرسال المهمة.',
      taskCompleted: 'تم إنجاز المهمة.',
      emergencyOpened: 'تم فتح نافذة بث الطوارئ. راجع التفاصيل قبل التأكيد.',
      emergencyIncoming: 'تم استلام تنبيه طوارئ.',
      alertResolved: 'تم حل تنبيه الطوارئ.',
      synced: 'تمت مزامنة النظام.',
      testSpeech: 'الوضع الصوتي في مستر إيجنت جاهز. القناة العربية تعمل.',
    },
    quickCommands: [
      { label: 'فحص النظام', text: 'تشغيل فحص صحة النظام' },
      { label: 'فحص أمني', text: 'تشغيل فحص أمني شامل' },
      { label: 'طوارئ', text: 'طوارئ انقطاع الكهرباء في المنطقة' },
    ],
    keywords: {
      emergency: ['طوارئ', 'إنذار', 'خطر', 'تنبيه', 'نجدة', 'emergency', 'alert', 'sos'],
      sync: ['مزامنة', 'تحديث', 'sync', 'refresh'],
      health: ['صحة', 'فحص النظام', 'بطارية', 'حالة', 'health'],
      security: ['أمني', 'أمن', 'حماية', 'فحص أمني', 'security'],
      logs: ['سجل', 'سجلات', 'ملخص', 'تقرير', 'log', 'logs'],
    },
  },
];

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  enabled: false,
  language: 'en-US',
  autoSpeakAlerts: true,
  autoSpeakTasks: true,
  autoDispatch: false,
  rate: 1.0,
  voiceURI: '',
};

export function getVoiceLanguage(code: VoiceLanguageCode): VoiceLanguageMeta {
  return VOICE_LANGUAGES.find((l) => l.code === code) || VOICE_LANGUAGES[0];
}

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  return window.speechSynthesis.getVoices();
}

export function findMatchingVoices(
  voices: SpeechSynthesisVoice[],
  langCode: VoiceLanguageCode
): SpeechSynthesisVoice[] {
  const meta = getVoiceLanguage(langCode);
  const targets = [langCode.toLowerCase(), ...meta.fallbackLangs.map((f) => f.toLowerCase())];
  const basePrefix = langCode.split('-')[0].toLowerCase();

  return voices.filter((v) => {
    const vl = v.lang.toLowerCase();
    return targets.some((t) => vl === t || vl.startsWith(`${t}-`)) || vl.startsWith(`${basePrefix}-`) || vl === basePrefix;
  });
}

export function pickBestVoice(
  voices: SpeechSynthesisVoice[],
  langCode: VoiceLanguageCode,
  preferredUri?: string
): { voice: SpeechSynthesisVoice | null; exactMatch: boolean } {
  if (voices.length === 0) return { voice: null, exactMatch: false };

  if (preferredUri) {
    const chosen = voices.find((v) => v.voiceURI === preferredUri);
    if (chosen) return { voice: chosen, exactMatch: true };
  }

  const lower = langCode.toLowerCase();
  const exact = voices.find((v) => v.lang.toLowerCase() === lower);
  if (exact) return { voice: exact, exactMatch: true };

  const meta = getVoiceLanguage(langCode);
  for (const fb of meta.fallbackLangs) {
    const fbl = fb.toLowerCase();
    const match = voices.find((v) => v.lang.toLowerCase() === fbl || v.lang.toLowerCase().startsWith(`${fbl}-`));
    if (match) return { voice: match, exactMatch: true };
  }

  const base = lower.split('-')[0];
  const prefixMatch = voices.find((v) => v.lang.toLowerCase().startsWith(base));
  if (prefixMatch) return { voice: prefixMatch, exactMatch: true };

  return { voice: null, exactMatch: false };
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synth cancel errors
  }
}

export interface SpeakResult {
  status: 'spoken' | 'fallback-lang' | 'unsupported';
  voiceName?: string;
}

export function speakText(
  text: string,
  settings: Pick<VoiceSettings, 'language' | 'rate' | 'voiceURI'>,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  },
  interrupt = true
): SpeakResult {
  const clean = text.trim();
  if (!clean || !isSpeechSynthesisSupported()) {
    callbacks?.onEnd?.();
    return { status: 'unsupported' };
  }

  try {
    if (interrupt) {
      window.speechSynthesis.cancel();
    }

    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = settings.language;
    utterance.rate = Math.max(0.7, Math.min(1.5, settings.rate || 1.0));
    utterance.pitch = 1.0;

    const voices = getAvailableVoices();
    const { voice, exactMatch } = pickBestVoice(voices, settings.language, settings.voiceURI);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }

    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = () => callbacks?.onError?.();

    window.speechSynthesis.speak(utterance);
    return {
      status: exactMatch ? 'spoken' : 'fallback-lang',
      voiceName: voice?.name,
    };
  } catch {
    callbacks?.onError?.();
    return { status: 'unsupported' };
  }
}

export type VoiceCommandIntent =
  | { kind: 'emergency'; text: string }
  | { kind: 'sync' }
  | { kind: 'shortcut'; category: 'health' | 'security' | 'logs'; text: string }
  | { kind: 'task'; text: string };

export function parseVoiceCommand(rawText: string, langCode: VoiceLanguageCode): VoiceCommandIntent {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const meta = getVoiceLanguage(langCode);

  if (meta.keywords.emergency.some((kw) => lower.includes(kw.toLowerCase()))) {
    return { kind: 'emergency', text };
  }
  if (meta.keywords.sync.some((kw) => lower.includes(kw.toLowerCase())) && text.length <= 28) {
    return { kind: 'sync' };
  }
  if (meta.keywords.health.some((kw) => lower.includes(kw.toLowerCase()))) {
    return { kind: 'shortcut', category: 'health', text };
  }
  if (meta.keywords.security.some((kw) => lower.includes(kw.toLowerCase()))) {
    return { kind: 'shortcut', category: 'security', text };
  }
  if (meta.keywords.logs.some((kw) => lower.includes(kw.toLowerCase()))) {
    return { kind: 'shortcut', category: 'logs', text };
  }

  return { kind: 'task', text };
}
