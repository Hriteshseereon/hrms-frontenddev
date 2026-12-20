/**
 * Splits a Server-Sent Events buffer into complete events.
 * @param {string} buffer text received so far and not yet parsed
 * @returns {{ events: { event: string, data: any }[], rest: string }}
 */
export function parseSse(buffer) {
  const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events = [];
  for (const block of blocks) {
    let event = "";
    let data = "";
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (!event) continue; // comments such as ": ping"
    try {
      events.push({ event, data: JSON.parse(data || "{}") });
    } catch {
      // an unreadable event is skipped rather than ending the answer
    }
  }
  return { events, rest };
}
