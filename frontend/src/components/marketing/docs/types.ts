/**
 * Text of the policy, help and FAQ pages. Strings may contain **bold** and [links](/path).
 * `list` is bulleted, `steps` is numbered, `sub` is a small heading and `note` is a highlighted box.
 */
export type Block = string | { list: string[] } | { steps: string[] } | { sub: string } | { note: string } | { table: { head: string[]; rows: string[][] } };

export interface DocSection { id: string; title: string; body: Block[] }
/** One searchable article or question. `id` is its anchor, e.g. /help#connect-gmail. */
export interface DocItem { id: string; title: string; body: Block[] }
export interface DocGroup { id: string; title: string; items: DocItem[] }
