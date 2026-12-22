type Child = Node | string | null | undefined | false;
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'children'>> & { class?: string; style?: string; aria?: Record<string, string>; data?: Record<string, string> };
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] { const e = document.createElement(tag), { class: c, style, aria, data, ...rest } = props; if (c) e.className = c; if (style) e.style.cssText = style; for (const [k, v] of Object.entries(aria ?? {})) e.setAttribute(`aria-${k}`, v); for (const [k, v] of Object.entries(data ?? {})) e.dataset[k] = v; Object.assign(e, rest); e.append(...kids.filter((k): k is Node | string => k !== null && k !== undefined && k !== false)); return e; }
export const set = (e: HTMLElement, ...kids: Child[]) => { e.replaceChildren(...kids.filter((k): k is Node | string => !!k)); };
/** Write only when changed, so the HUD does not dirty layout every frame. */
export const text = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
export const show = (e: HTMLElement, on: boolean) => { if (e.hidden === on) e.hidden = !on; };
export const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
