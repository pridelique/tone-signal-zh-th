// Practice words: four syllables, each in all four tones.
// The Thai meanings were written with AI help: have a Chinese teacher check them (see README).

import type { Tone } from '../tone/classify'

export type Word = {
  id: string // file-name friendly, e.g. "ma3"
  syllable: string
  tone: Tone
  hanzi: string
  pinyin: string
  thai: string
}

const w = (syllable: string, tone: Tone, hanzi: string, pinyin: string, thai: string): Word => ({
  id: `${syllable}${tone}`,
  syllable,
  tone,
  hanzi,
  pinyin,
  thai,
})

export const WORDS: Word[] = [
  w('ma', 1, '妈', 'mā', 'แม่'),
  w('ma', 2, '麻', 'má', 'ชา (มึนชา), ป่าน'),
  w('ma', 3, '马', 'mǎ', 'ม้า'),
  w('ma', 4, '骂', 'mà', 'ด่า'),
  w('ba', 1, '八', 'bā', 'แปด'),
  w('ba', 2, '拔', 'bá', 'ถอน, ดึงออก'),
  w('ba', 3, '把', 'bǎ', 'จับ, ถือ'),
  w('ba', 4, '爸', 'bà', 'พ่อ'),
  w('yi', 1, '一', 'yī', 'หนึ่ง'),
  w('yi', 2, '姨', 'yí', 'น้าสาว, ป้า (พี่น้องของแม่)'),
  w('yi', 3, '椅', 'yǐ', 'เก้าอี้ (ใน 椅子)'),
  w('yi', 4, '亿', 'yì', 'ร้อยล้าน'),
  w('wu', 1, '屋', 'wū', 'ห้อง, บ้าน'),
  w('wu', 2, '无', 'wú', 'ไม่มี'),
  w('wu', 3, '五', 'wǔ', 'ห้า'),
  w('wu', 4, '雾', 'wù', 'หมอก'),
]

export const SYLLABLES = [...new Set(WORDS.map((x) => x.syllable))]

export const TONE_NAMES: Record<Tone, string> = {
  1: 'Tone 1 · high level (55)',
  2: 'Tone 2 · rising (35)',
  3: 'Tone 3 · low dipping (214 / 21)',
  4: 'Tone 4 · falling (51)',
}
