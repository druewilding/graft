// Draws one row of the graph as an SVG. Rows sit edge to edge, so a lane's
// line leaves the bottom of one row where it enters the top of the next.

export const LANE_WIDTH = 16;
export const ROW_HEIGHT = 28;

const x = (lane) => lane * LANE_WIDTH + LANE_WIDTH / 2;

export function drawRow(row, width, { current = false, merge = false } = {}) {
  const mid = ROW_HEIGHT / 2;
  const cx = x(row.column);
  const paths = [];
  const line = (d, color) => paths.push(`<path class="graft-lane-${color}" d="${d}"/>`);

  for (const { lane, color } of row.passing) line(`M${x(lane)} 0V${ROW_HEIGHT}`, color);
  for (const { lane, color } of row.incoming) {
    line(lane === row.column ? `M${cx} 0V${mid}` : `M${x(lane)} 0C${x(lane)} ${mid} ${cx} 0 ${cx} ${mid}`, color);
  }
  for (const { lane, color } of row.outgoing) {
    const lx = x(lane);
    line(
      lane === row.column
        ? `M${cx} ${mid}V${ROW_HEIGHT}`
        : `M${cx} ${mid}C${cx} ${ROW_HEIGHT} ${lx} ${mid} ${lx} ${ROW_HEIGHT}`,
      color
    );
  }

  const nodeClass = `graft-node graft-lane-${row.color}${merge ? " graft-node--merge" : ""}${current ? " graft-node--current" : ""}`;
  const node = `<circle class="${nodeClass}" cx="${cx}" cy="${mid}" r="${current ? 5 : 4}"/>`;
  const svgWidth = Math.max(1, width) * LANE_WIDTH;
  return `<svg class="graft-graph" width="${svgWidth}" height="${ROW_HEIGHT}" viewBox="0 0 ${svgWidth} ${ROW_HEIGHT}" aria-hidden="true">${paths.join("")}${node}</svg>`;
}
