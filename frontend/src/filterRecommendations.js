import { photoFilters } from './photoFilters.js';
import { stripDesigns } from './stripDesigns.js';

// Decision support: rank every filter for a strip design with a transparent weighted score.
// Criteria: colour tone, photographic era, texture fit, and shared mood. The user still chooses freely.
export const criteriaWeights = { tone: .4, era: .2, texture: .2, mood: .2 };
const eras = ['antique', 'classic', 'retro', 'modern'];

export const filterTraits = {
  original: { tone: 'neutral', era: 'modern', texture: 0, moods: ['fresh', 'bright'] },
  vintage: { tone: 'warm', era: 'retro', texture: 0, moods: ['cozy', 'romantic'] },
  mono: { tone: 'mono', era: 'classic', texture: 0, moods: ['dramatic', 'timeless'] },
  sepia: { tone: 'warm', era: 'antique', texture: 0, moods: ['nostalgic', 'timeless'] },
  faded: { tone: 'soft', era: 'retro', texture: 0, moods: ['dreamy', 'calm'] },
  retro77: { tone: 'rosy', era: 'retro', texture: 0, moods: ['playful', 'bright'] },
  matte: { tone: 'warm', era: 'retro', texture: 0, moods: ['calm', 'cozy'] },
  silver: { tone: 'mono', era: 'classic', texture: 0, moods: ['dramatic', 'glamorous'] },
  oldphoto: { tone: 'warm', era: 'antique', texture: .6, moods: ['nostalgic', 'candid'] },
  grunge: { tone: 'neutral', era: 'antique', texture: 1, moods: ['edgy', 'nostalgic'] },
  disposable: { tone: 'warm', era: 'retro', texture: .6, moods: ['playful', 'candid'] },
  clarendon: { tone: 'cool', era: 'modern', texture: 0, moods: ['bright', 'fresh'] },
  gingham: { tone: 'soft', era: 'modern', texture: 0, moods: ['dreamy', 'calm'] },
  valencia: { tone: 'soft', era: 'retro', texture: 0, moods: ['nostalgic', 'calm'] },
  nashville: { tone: 'rosy', era: 'retro', texture: 0, moods: ['romantic', 'cozy'] },
};

// tones: preferred first. texture: how much grain/wear suits the frame (0 = keep it clean).
export const designTraits = {
  'retro-instant': { tones: ['warm', 'soft'], era: 'retro', texture: .5, moods: ['candid', 'nostalgic'], palette: 'warm instant paper' },
  'retro-postage': { tones: ['warm', 'neutral'], era: 'antique', texture: .7, moods: ['nostalgic', 'timeless'], palette: 'aged postage paper' },
  'retro-cinema': { tones: ['mono', 'warm'], era: 'classic', texture: .2, moods: ['glamorous', 'dramatic'], palette: 'red carpet and gold' },
  'retro-victorian': { tones: ['warm', 'mono'], era: 'antique', texture: .4, moods: ['timeless', 'romantic'], palette: 'Victorian scrollwork' },
  film: { tones: ['mono', 'neutral'], era: 'classic', texture: .5, moods: ['candid', 'dramatic'], palette: 'black film stock' },
  classic: { tones: ['neutral', 'warm'], era: 'modern', texture: .2, moods: ['timeless', 'calm'], palette: 'cream border' },
  rose: { tones: ['rosy', 'warm'], era: 'modern', texture: 0, moods: ['romantic', 'bright'], palette: 'blush pink' },
  midnight: { tones: ['mono', 'cool'], era: 'classic', texture: .2, moods: ['dramatic', 'glamorous'], palette: 'deep ink and gold' },
  meadow: { tones: ['soft', 'neutral'], era: 'retro', texture: .1, moods: ['calm', 'dreamy'], palette: 'soft sage' },
  chiikawa: { tones: ['rosy', 'neutral'], era: 'modern', texture: 0, moods: ['playful', 'bright'], palette: 'strawberry pink' },
  hachiware: { tones: ['soft', 'neutral'], era: 'modern', texture: 0, moods: ['playful', 'fresh'], palette: 'cloud blue' },
  usagi: { tones: ['warm', 'neutral'], era: 'modern', texture: 0, moods: ['playful', 'bright'], palette: 'butter yellow' },
};

const toneWords = { warm: 'warm', soft: 'soft, faded', neutral: 'natural', mono: 'black-and-white', rosy: 'rosy', cool: 'cool' };

export function scoreFilter(designId, filterId) {
  const design = designTraits[designId], filter = filterTraits[filterId];
  if (!design || !filter) throw new Error('Unknown design or filter.');
  const toneRank = design.tones.indexOf(filter.tone);
  const criteria = {
    tone: toneRank === 0 ? 1 : toneRank > 0 ? .7 : 0,
    era: 1 - Math.abs(eras.indexOf(design.era) - eras.indexOf(filter.era)) / (eras.length - 1),
    texture: 1 - Math.abs(design.texture - filter.texture),
    mood: Math.min(1, filter.moods.filter(mood => design.moods.includes(mood)).length / 1.5),
  };
  const score = Object.entries(criteriaWeights).reduce((sum, [key, weight]) => sum + weight * criteria[key], 0);
  return { score: Math.round(score * 1000) / 1000, criteria };
}

function reasonFor(design, filter, criteria) {
  const traits = designTraits[design.id], ft = filterTraits[filter.id];
  const best = Object.keys(criteriaWeights).sort((a, b) => criteriaWeights[b] * criteria[b] - criteriaWeights[a] * criteria[a])[0];
  if (best === 'tone') return `${toneWords[ft.tone][0].toUpperCase()}${toneWords[ft.tone].slice(1)} tones suit the ${traits.palette}.`;
  if (best === 'mood') return `Shares the frame’s ${ft.moods.find(mood => traits.moods.includes(mood))} mood.`;
  if (best === 'texture') return traits.texture >= .5 ? 'Its grain matches the frame’s worn, vintage paper.' : 'A clean finish keeps the frame’s artwork crisp.';
  return `Fits the frame’s ${traits.era} look.`;
}

export const minimumScore = .5;

export function recommendFilters(designId, count = 3) {
  const design = stripDesigns.find(item => item.id === designId);
  if (!design) return [];
  return photoFilters
    .map((filter, order) => ({ filter, order, ...scoreFilter(designId, filter.id) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .filter(item => item.score >= minimumScore)
    .slice(0, count)
    .map(({ filter, score, criteria }) => ({ id: filter.id, name: filter.name, score, reason: reasonFor(design, filter, criteria) }));
}
