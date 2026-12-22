export type XPalette = {
  name: string;
  colors: [string, string, string, string, string, string];
};

export const xPalettes: XPalette[] = [
  { name: "X", colors: ["#fc618d", "#7bd88f", "#fce566", "#fd9353", "#948ae3", "#5ad4e6"] },
  { name: "Madrid", colors: ["#cc0033", "#009933", "#b8860b", "#0099cc", "#6633cc", "#0099cc"] },
  { name: "Lahabana", colors: ["#fc618d", "#7bd88f", "#e5ff9d", "#fd9353", "#948ae3", "#5ad4e6"] },
  { name: "Miami", colors: ["#FF4C8B", "#7FFFD4", "#FFD84C", "#00FFA8", "#D36CFF", "#47CFFF"] },
  { name: "Paris", colors: ["#fc618d", "#7bd88f", "#fce566", "#a3f3ff", "#c4bdff", "#a3f3ff"] },
  { name: "Tokio", colors: ["#fc618d", "#7bd88f", "#fce566", "#fd9353", "#948ae3", "#5ad4e6"] },
  { name: "Oslo", colors: ["#e05561", "#8cc265", "#d18f52", "#4aa5f0", "#c162de", "#42b3c2"] },
  { name: "Helsinki", colors: ["#1faa9e", "#733d9a", "#2e70ad", "#b55a0f", "#3e9d21", "#bd4c3d"] },
  { name: "Berlin", colors: ["#999999", "#bbbbbb", "#dddddd", "#888888", "#aaaaaa", "#cccccc"] },
  { name: "London", colors: ["#333333", "#444444", "#555555", "#666666", "#777777", "#888888"] },
  { name: "Praha", colors: ["#FF5555", "#B8E6A0", "#FFE4A3", "#BD93F9", "#FF9AA2", "#8BE9FD"] },
  { name: "Bogota", colors: ["#fc618d", "#7bd88f", "#ffed89", "#47e6ff", "#ff9999", "#47e6ff"] },
];

export const xAccentColors = xPalettes[0].colors;
