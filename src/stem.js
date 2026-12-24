// Search works on word stems, so "любовь" finds "любви" and "loved" finds "love".
import snowball from 'snowball-stemmers';

const STEMMERS = { en: snowball.newStemmer('english'), ru: snowball.newStemmer('russian') };

export const words = (text) =>
  text.normalize('NFC').toLowerCase().replace(/ё/g, 'е').replace(/[’ʼ]/g, "'").replace(/'s\b/g, '')
    .match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu)?.map((w) => w.replace(/'/g, '')) ?? [];

export const stems = (text, lang) => words(text).map((w) => STEMMERS[lang].stem(w));
