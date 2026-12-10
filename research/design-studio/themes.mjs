const initialThemes = {
  standard: { paper:"#ffffff", ink:"#18233c", grid:"#d8e0e9", first:"#236b50", second:"#5959ab", opacity:100, padding:12, font:"sans", size:12, weight:2.5, line:"mixed", gridLines:true, axis:true, legend:true, values:true, markers:true, pattern:false, gradient:false, shadow:false, motion:false, emphasis:false, note:"", notePosition:"start" },
  business: { paper:"#ffffff", ink:"#202d35", grid:"#ced8dc", first:"#225878", second:"#8b591f", opacity:100, padding:16, font:"sans", size:12, weight:2.5, line:"mixed", gridLines:true, axis:true, legend:true, values:true, markers:true, pattern:true, gradient:false, shadow:false, motion:false, emphasis:false, note:"", notePosition:"start" },
  presentation: { paper:"#fff8ed", ink:"#302114", grid:"#d9cabb", first:"#b14a28", second:"#1b6874", opacity:100, padding:20, font:"sans", size:13, weight:3.8, line:"mixed", gridLines:false, axis:true, legend:true, values:true, markers:true, pattern:true, gradient:false, shadow:false, motion:false, emphasis:true, note:"先頭の項目に注目", notePosition:"start" },
  technical: { paper:"#f6f8fc", ink:"#202d44", grid:"#bac6d7", first:"#254c9c", second:"#7f3b69", opacity:100, padding:14, font:"mono", size:11, weight:2.3, line:"mixed", gridLines:true, axis:true, legend:true, values:true, markers:true, pattern:true, gradient:false, shadow:false, motion:false, emphasis:false, note:"単位と目盛の間隔を確認", notePosition:"end" },
  web: { paper:"#17263a", ink:"#f1f8fd", grid:"#496279", first:"#59d7c4", second:"#ffbe79", opacity:95, padding:16, font:"sans", size:12, weight:3.4, line:"mixed", gridLines:true, axis:true, legend:true, values:true, markers:true, pattern:true, gradient:true, shadow:true, motion:true, emphasis:true, note:"先頭の項目に注目", notePosition:"start" }
};

const addedDefaults = { legendPosition:"bottom", lightness:0, saturation:0 };
export const themes = Object.fromEntries(Object.entries({
  ...initialThemes,
  education:{ ...initialThemes.presentation, size:14, note:"各月の値を表と照合", motion:false },
  mobile:{ ...initialThemes.business, size:14, padding:4, legendPosition:"top", values:false },
  print:{ ...initialThemes.business, ink:"#111111", first:"#424242", second:"#777777", motion:false },
}).map(([name, theme]) => [name, { ...addedDefaults, ...theme }]));

export const fields = [
  ["色・文字", [
    ["paper","背景","color"],["ink","文字・軸","color"],["grid","目盛線の色","color"],
    ["first","配色 A","color"],["second","配色 B","color"],
    ["lightness","系列色の明度補正（ポイント）","number",-25,25,1],["saturation","系列色の彩度補正（ポイント）","number",-100,50,1],["font","フォント",{sans:"ゴシック",serif:"明朝",mono:"等幅"}],
    ["size","文字サイズ","number",10,14,1],["padding","図の外側の余白","number",0,24,1]
  ]], ["線・ラベル", [
    ["weight","データ線幅","number",1,5,.1],["line","線種",{mixed:"系列別",solid:"実線",dashed:"破線"}],
    ["gridLines","目盛線","checkbox"],["axis","軸線","checkbox"],["legend","凡例","checkbox"],["legendPosition","凡例の位置",{top:"上",bottom:"下"}],
    ["values","数値ラベル","checkbox"],["markers","マーカー","checkbox"],["pattern","模様・輪郭","checkbox"]
  ]], ["演出・注釈", [
    ["opacity","データ描画の濃さ（%）","number",40,100,1],["gradient","グラデーション","checkbox"],
    ["shadow","影","checkbox"],["motion","表示時の動き","checkbox"],["emphasis","先頭項目の強調","checkbox"],
    ["note","注釈（30文字まで）","text"],["notePosition","注釈の配置",{start:"左寄せ",end:"右寄せ"}]
  ]]
];

export const fonts = {
  sans: '"Yu Gothic UI", system-ui, sans-serif',
  serif: '"Yu Mincho", Georgia, serif',
  mono: 'ui-monospace, monospace'
};

export function validateTheme(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) throw new TypeError("デザイン設定を読み取れません。");
  const result = {};
  for (const [, entries] of fields) {
    for (const [key, label, type, min, max] of entries) {
      const value = Object.hasOwn(source, key) ? source[key] : addedDefaults[key];
      const valid = type === "color" ? typeof value === "string" && /^#[\da-f]{6}$/i.test(value)
        : type === "checkbox" ? typeof value === "boolean"
        : type === "number" ? typeof value === "number" && value >= min && value <= max
        : type === "text" ? typeof value === "string" && [...value].length <= 30 && !/[\x00-\x1f]/.test(value)
        : typeof value === "string" && Object.hasOwn(type, value);
      if (!valid) throw new TypeError(`${label}の設定値が範囲外です。`);
      result[key] = value;
    }
  }
  return result;
}

export function contrast(a, b) {
  function luminance(hex) {
    const rgb = hex.slice(1).match(/../g).map((component) => parseInt(component, 16) / 255);
    const linear = rgb.map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
  }
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

// Adjust only the series palette; data and plot positions remain unchanged.
export function adjustSeriesColor(hex, lightness, saturation) {
  if (!lightness && !saturation) return hex;
  const [red, green, blue] = hex.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const range = max - min;
  const middle = (max + min) / 2;
  const hue = !range ? 0 : max === red ? ((green - blue) / range + 6) % 6
    : max === green ? 2 + (blue - red) / range : 4 + (red - green) / range;
  const chroma = range ? range / (1 - Math.abs(2 * middle - 1)) : 0;
  const percent = (number) => Math.min(100, Math.max(0, number));
  return `hsl(${hue * 60} ${percent(chroma * 100 + saturation)}% ${percent(middle * 100 + lightness)}%)`;
}
