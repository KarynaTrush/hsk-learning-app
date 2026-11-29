export const PROVERBS = [
  { zh: "千里之行，始于足下", py: "qiān lǐ zhī xíng, shǐ yú zúxià", ru: "Путь в тысячу ли начинается с первого шага.", pl: "Podróż tysiąca li zaczyna się od pierwszego kroku.", en: "A journey of a thousand miles begins with a single step." },
  { zh: "学无止境", py: "xué wú zhǐ jìng", ru: "Учению нет предела.", pl: "Nauce nie ma końca.", en: "There is no end to learning." },
  { zh: "熟能生巧", py: "shú néng shēng qiǎo", ru: "Практика рождает мастерство.", pl: "Praktyka czyni mistrza.", en: "Practice makes perfect." },
  { zh: "有志者事竟成", py: "yǒu zhì zhě shì jìng chéng", ru: "У кого есть цель, тот своего добьётся.", pl: "Kto ma cel, ten ją osiągnie.", en: "Where there is a will, there is a way." },
  { zh: "不怕慢，就怕站", py: "bú pà màn, jiù pà zhàn", ru: "Не бойся идти медленно, бойся стоять на месте.", pl: "Nie bój się iść powoli, bój się stać w miejscu.", en: "Do not fear going slowly, fear standing still." },
  { zh: "温故知新", py: "wēn gù zhī xīn", ru: "Повторяя старое, узнаёшь новое.", pl: "Powtarzając stare, poznajesz nowe.", en: "Review the old to learn the new." },
  { zh: "三人行，必有我师", py: "sān rén xíng, bì yǒu wǒ shī", ru: "Среди троих путников всегда найдётся мой учитель.", pl: "Gdy idą trzy osoby, jedna z nich jest moim nauczycielem.", en: "Among three people walking, one is sure to be my teacher." },
  { zh: "活到老，学到老", py: "huó dào lǎo, xué dào lǎo", ru: "Живи до старости, учись до старости.", pl: "Żyj do starości i ucz się do starości.", en: "Live until old age, learn until old age." },
  { zh: "水滴石穿", py: "shuǐ dī shí chuān", ru: "Капля камень точит.", pl: "Kropla drąży skałę.", en: "Dripping water wears through stone." },
  { zh: "一步一个脚印", py: "yí bù yí gè jiǎoyìn", ru: "Каждый шаг оставляет свой след.", pl: "Każdy krok zostawia swój ślad.", en: "Every step leaves its own footprint." },
];

export const SEAL_CHOICES = ["福", "运", "爱", "和", "勇", "梦", "乐", "美", "智", "诚", "安", "力"];

export function proverbOfDay(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  return PROVERBS[day % PROVERBS.length];
}