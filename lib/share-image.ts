type ShareImageInput = {
  text: string;
  author: string;
  streak: number;
  streakUnit: string;
  totalCheckins: number;
  goalLabel: string;
  achievedDate: string | null;
};

function xml(value: string) {
  return value
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '�')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function lines(value: string, width: number, limit: number) {
  const characters = Array.from(value.replace(/\s+/gu, ' ').trim());
  if (characters.length > width * limit) {
    characters.length = width * limit - 1;
    characters.push('…');
  }
  const result = [];
  for (let offset = 0; offset < characters.length; offset += width)
    result.push(xml(characters.slice(offset, offset + width).join('')));
  return result;
}

export function buildShareSvg(input: ShareImageInput) {
  const {
    text,
    author,
    streak,
    streakUnit,
    totalCheckins,
    goalLabel,
    achievedDate,
  } = input;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" lang="ja" role="img" aria-labelledby="title description">
  <title id="title">満願達成！ | commit-board</title>
  <desc id="description">${xml(author)}：${xml(text)}</desc>
  <rect width="1200" height="630" fill="#e7e8f1"/>
  <rect x="20" y="20" width="1160" height="590" rx="12" fill="#fcfcfa"/>
  <g font-family="sans-serif" fill="#353d78">
    <text x="68" y="82" font-size="30" font-weight="bold">commit-board</text>
    <g transform="translate(1050 145) rotate(-9)">
      <circle r="74" fill="none" stroke="#353d78" stroke-width="4"/>
      <circle r="65" fill="none" stroke="#353d78"/>
      <text y="15" text-anchor="middle" font-family="serif" font-size="46" font-weight="bold">満願</text>
    </g>
    <text x="68" y="157" font-size="48" font-family="serif" font-weight="bold">満願達成！</text>
    <text x="68" y="203" font-size="24">${xml(goalLabel)}</text>
    <g fill="#24292b" font-family="serif" font-weight="bold" font-size="36">${lines(
      text,
      28,
      3,
    )
      .map(
        (line, index) => `<text x="68" y="${274 + index * 46}">${line}</text>`,
      )
      .join('')}</g>
    <text x="68" y="418" font-size="24" fill="#545b56">宣言者：${lines(author, 25, 1).join('')}</text>
    ${achievedDate ? `<text x="1132" y="418" text-anchor="end" font-size="24" fill="#545b56">達成日：${xml(achievedDate)}</text>` : ''}
    <path d="M68 448H1132" stroke="#bcc4ba"/>
    <text x="68" y="495" font-size="24">現在の連続</text>
    <text x="68" y="567" font-size="64" font-weight="bold">${xml(String(streak))}<tspan font-size="30">${xml(streakUnit)}</tspan></text>
    <text x="620" y="495" font-size="24">総チェックイン</text>
    <text x="620" y="567" font-size="64" font-weight="bold">${xml(String(totalCheckins))}<tspan font-size="30">回</tspan></text>
  </g>
</svg>`;
}
