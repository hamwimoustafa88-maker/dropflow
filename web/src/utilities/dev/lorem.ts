// SPDX-License-Identifier: GPL-3.0-or-later
// Placeholder text. English layouts get the classic Latin "lorem ipsum" words (Cicero, public domain); Arabic layouts get
// filler written for DropFlow from ordinary Modern Standard Arabic words, so the shapes and word lengths look real
// while the sentences mean nothing in particular.

export const LATIN = (
  "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua " +
  "enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in " +
  "reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa " +
  "qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nunc gravida purus vitae ornare mauris " +
  "integer placerat felis porta viverra accumsan quisque semper faucibus libero fermentum morbi tristique senectus netus"
).split(" ");

export const ARABIC_FILLER = (
  "في هذا اليوم كان الطريق طويلا بين المدينة والقرية حيث تمتد الحقول الخضراء على جانبي النهر وتظهر البيوت " +
  "الصغيرة من بعيد مع أصوات الطيور عند الصباح يجلس الناس في المقهى القديم يتحدثون عن العمل والسفر والكتب " +
  "الجديدة التي وصلت إلى المكتبة العامة وفي المساء تضاء الشوارع بالمصابيح ويعود الأطفال من المدرسة يحملون " +
  "دفاتر ملونة وأقلاما كثيرة تتغير الفصول ببطء فيأتي الشتاء بالمطر والرياح ثم يعود الربيع بالأزهار " +
  "والهواء المعتدل يكتب الكاتب صفحة بعد صفحة ويرسم الفنان لوحة بألوان هادئة ويبني المهندس جسرا متينا فوق " +
  "الوادي بينما يزرع المزارع أشجار الزيتون والبرتقال على التلال القريبة ويبيع التاجر الخبز والجبن والعسل " +
  "في السوق المزدحم قرب الساحة الكبيرة وتبقى الذكريات الجميلة حاضرة في كل مكان مع كل خطوة جديدة نحو المستقبل"
).split(" ");

export type LoremUnit = "words" | "sentences" | "paragraphs";

const pick = (list: readonly string[], rnd: () => number) => list[Math.floor(rnd() * list.length)];

function sentence(list: readonly string[], rnd: () => number, arabic: boolean): string {
  const n = 6 + Math.floor(rnd() * 10);
  const words: string[] = [];
  for (let i = 0; i < n; i++) {
    let w = pick(list, rnd);
    while (words.length && w === words[words.length - 1]) w = pick(list, rnd);
    words.push(w);
  }
  if (n > 9) words[Math.floor(n / 2)] += arabic ? "،" : ",";
  const text = words.join(" ");
  return arabic ? `${text}.` : `${text[0].toUpperCase()}${text.slice(1)}.`;
}

export function lorem(unit: LoremUnit, count: number, language: "latin" | "arabic", classicStart = true, rnd: () => number = Math.random): string {
  const arabic = language === "arabic";
  const list = arabic ? ARABIC_FILLER : LATIN;
  const n = Math.max(1, Math.min(500, Math.floor(count)));
  const start = arabic ? "" : "Lorem ipsum dolor sit amet, consectetur adipiscing elit.";
  if (unit === "words") {
    const words = Array.from({ length: n }, () => pick(list, rnd));
    if (classicStart && !arabic) LATIN.slice(0, Math.min(n, 5)).forEach((w, i) => (words[i] = w));
    const text = words.join(" ");
    return arabic ? text : text[0].toUpperCase() + text.slice(1);
  }
  const sentences = (k: number) => Array.from({ length: k }, () => sentence(list, rnd, arabic));
  if (unit === "sentences") {
    const s = sentences(n);
    if (classicStart && start) s[0] = start;
    return s.join(" ");
  }
  const paras = Array.from({ length: n }, () => sentences(3 + Math.floor(rnd() * 4)));
  if (classicStart && start) paras[0][0] = start;
  return paras.map((p) => p.join(" ")).join("\n\n");
}
