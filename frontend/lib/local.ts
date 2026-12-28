import { Item, api, User, allRecords } from "./core";
type State = { user: User; items: Item[] };
type Pending = {
  path: string;
  payload: Item | { file: File; meta: string };
  owner: string;
};
function db() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("field-journal", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("cache");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function storage<T>(key: string, value?: unknown) {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction("cache", "readwrite"),
      s = tx.objectStore("cache"),
      req =
        value === undefined
          ? s.get(key)
          : value === null
            ? s.delete(key)
            : s.put(value, key);
    tx.oncomplete = () => {
      d.close();
      resolve(req.result);
    };
    tx.onabort = () => reject(tx.error);
  });
}
export async function getLocal() {
  return storage<State>("last");
}
export async function clear() {
  await storage("last", null);
  await storage("queue", null);
}
export async function queue(p: Pending) {
  const q = (await storage<Pending[]>("queue")) || [];
  await storage("queue", [...q, p]);
  return q.length + 1;
}
export function photoForm(p: { file: File; meta: string }) {
  const form = new FormData();
  form.append("file", p.file);
  form.append("payload", p.meta);
  return form;
}
export async function load() {
  const user = await api<User>("me");
  const q = (await storage<Pending[]>("queue")) || [];
  if (q.some((r) => r.owner !== user.id)) await clear();
  else
    while (q.length) {
      const p = q[0];
      await api(p.path, "file" in p.payload ? photoForm(p.payload) : p.payload);
      q.shift();
      await storage("queue", q);
    }
  const items = await allRecords();
  if (user.prefs.offline === "yes") await storage("last", { user, items });
  else await clear();
  return { user, items };
}
const dict: Record<string, string[]> = {
  Farm: ["పొలం", "खेत", "வயல்"],
  Home: ["హోమ్", "होम", "முகப்பு"],
  "My farms": ["నా పొలాలు", "मेरे खेत", "என் வயல்கள்"],
  Satellite: ["ఉపగ్రహం", "उपग्रह", "செயற்கைக்கோள்"],
  "Crop Doctor": ["పంట వైద్యుడు", "फसल डॉक्टर", "பயிர் மருத்துவர்"],
  Weather: ["వాతావరణం", "मौसम", "வானிலை"],
  Calendar: ["క్యాలెండర్", "कैलेंडर", "நாட்காட்டி"],
  "Crop cycles": ["పంట కాలాలు", "फसल चक्र", "பயிர் சுழற்சி"],
  "Soil tests": ["నేల పరీక్షలు", "मिट्टी परीक्षण", "மண் பரிசோதனை"],
  Irrigation: ["నీటిపారుదల", "सिंचाई", "நீர்ப்பாசனம்"],
  Harvest: ["కోత", "कटाई", "அறுவடை"],
  "Market prices": ["మార్కెట్ ధరలు", "बाज़ार भाव", "சந்தை விலை"],
  Finance: ["ఆర్థికం", "वित्त", "நிதி"],
  Inventory: ["నిల్వలు", "भंडार", "சரக்கு"],
  Machinery: ["యంత్రాలు", "मशीनरी", "இயந்திரங்கள்"],
  Livestock: ["పశువులు", "पशु", "கால்நடை"],
  Sensors: ["సెన్సార్లు", "सेंसर", "உணரிகள்"],
  Reports: ["నివేదికలు", "रिपोर्ट", "அறிக்கைகள்"],
  "AI assistant": ["AI సహాయకుడు", "AI सहायक", "AI உதவியாளர்"],
  Community: ["రైతు వేదిక", "समुदाय", "சமூகம்"],
  Marketplace: ["విక్రయాలు", "मंडी", "விற்பனை"],
  "Expert help": ["నిపుణుల సాయం", "विशेषज्ञ सहायता", "நிபுணர் உதவி"],
  Profile: ["ప్రొఫైల్", "प्रोफ़ाइल", "சுயவிவரம்"],
  Alerts: ["హెచ్చరికలు", "अलर्ट", "அறிவிப்புகள்"],
  Save: ["భద్రపరచు", "सहेजें", "சேமி"],
  Cancel: ["రద్దు", "रद्द करें", "ரத்து"],
  Name: ["పేరు", "नाम", "பெயர்"],
  Date: ["తేదీ", "तारीख", "தேதி"],
  Notes: ["గమనికలు", "नोट्स", "குறிப்பு"],
  "Add farm": ["పొలం జోడించు", "खेत जोड़ें", "பண்ணை சேர்"],
  "Add field": ["భాగం జోడించు", "भूखंड जोड़ें", "வயல் சேர்"],
  "Add task": ["పని జోడించు", "काम जोड़ें", "பணி சேர்"],
  "Good morning": ["శుభోదయం", "सुप्रभात", "காலை வணக்கம்"],
  "Good afternoon": ["శుభ మధ్యాహ్నం", "नमस्कार", "மதிய வணக்கம்"],
  "Good evening": ["శుభ సాయంత్రం", "शुभ संध्या", "மாலை வணக்கம்"],
  "Sign out": ["నిష్క్రమించు", "साइन आउट", "வெளியேறு"],
  Language: ["భాష", "भाषा", "மொழி"],
  "Open tasks": ["చేయాల్సిన పనులు", "बाकी कार्य", "நிலுவைப் பணிகள்"],
  "All farms": ["అన్ని పొలాలు", "सभी खेत", "அனைத்து பண்ணைகள்"],
};
export function translate(lang: string) {
  return (key: string) => dict[key]?.[["te", "hi", "ta"].indexOf(lang)] || key;
}
