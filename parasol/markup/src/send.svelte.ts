/**
 * Send: hands Markup's queued notes to the app (`markupConfig.send.onsend`), which makes them
 * tasks or passes them to an agent, then moves each one that went to the Sent list. While the
 * agent has notes it hasn't finished, it asks where it's got to every few seconds.
 */
import { report } from './report';
import { getShot, pruneShots } from './shots';
import { markup, markupConfig, saveMarkup, sendSettings, SENT_KEEP, type Mark, type SendNote, type SentMark } from './state.svelte';

const firstLine = (text: string) => text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';

/** A title from a note: its first line, cut at a word near 80 characters. */
export function titleOf(text: string, max = 80): string {
	const line = firstLine(text);
	if (line.length <= max) return line;
	const cut = line.slice(0, max);
	const space = cut.lastIndexOf(' ');
	return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

/** What a mark says, in words: a note's text, or what an edit or style mark changes. */
function textOf(m: Mark): string {
	if (m.kind === 'note') return m.note ?? '';
	if (m.kind === 'edit') return m.from ? `Change “${m.from}” to “${m.to}”` : `Add the tooltip “${m.to}”`;
	return `Restyle ${m.element}: ${Object.entries(m.styles ?? {})
		.map(([p, { to }]) => `${p}: ${to}`)
		.join('; ')}`;
}

/** What a mark asks for, to see whether it changed (its screenshot can arrive meanwhile). */
const saysOf = (m: Mark) => JSON.stringify([m.note, m.from, m.to, m.styles]);

/** The note Send hands the app for one mark (and its screenshot, if it has one). */
export function notePayload(
	m: Mark,
	shot: Blob | null,
	page: { url: string; theme: 'light' | 'dark'; viewport: { width: number; height: number; dpr: number } } = here()
): SendNote {
	const text = textOf(m);
	return {
		id: m.id,
		mark: m,
		title: titleOf(text) || m.element,
		text,
		element: m.element,
		source: m.pick?.source ?? m.at,
		chain: m.pick?.chain ?? m.usedFrom,
		selector: m.pick?.selector ?? null,
		box: m.pick?.box ?? null,
		viewport: m.pick?.viewport ?? page.viewport,
		url: page.url,
		theme: page.theme,
		created: m.created,
		shot,
		report: report([m])
	};
}

function here() {
	const dark = document.documentElement.classList.contains('dark') || getComputedStyle(document.documentElement).colorScheme.includes('dark');
	return {
		url: location.href,
		theme: dark ? ('dark' as const) : ('light' as const),
		viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio || 1 }
	};
}

/**
 * Sends every queued mark (or those in `ids`). Resolves to how many went and the first error, if
 * any; marks that failed stay in the queue, and so does one changed while it was being sent (what
 * went is what it said before).
 */
export async function sendMarks(ids?: string[]): Promise<{ sent: number; failed: number; error?: string }> {
	const send = markupConfig.send;
	if (!send || markup.sending) return { sent: 0, failed: 0 };
	const marks = $state.snapshot(markup.marks.filter((m) => !ids || ids.includes(m.id))) as Mark[];
	if (!marks.length) return { sent: 0, failed: 0 };
	markup.sending = true;
	try {
		const notes = await Promise.all(marks.map(async (m) => notePayload(m, m.shot ? await getShot(m.id) : null)));
		let results;
		try {
			results = await send.onsend(notes, sendSettings());
		} catch (e) {
			return { sent: 0, failed: marks.length, error: e instanceof Error ? e.message : String(e) };
		}
		const now = new Date().toISOString();
		const sent: SentMark[] = [];
		let error: string | undefined;
		for (const r of results) {
			if (!r.ok) {
				error ??= r.error;
				continue;
			}
			const m = marks.find((x) => x.id === r.id);
			if (!m) continue;
			sent.push({ ...m, sentAt: now, task: r.task, agent: r.agent, ...(r.agent ? { state: 'queued' as const } : {}) });
		}
		const gone = new Set(sent.map((s) => s.id));
		const asSent = new Map(marks.map((m) => [m.id, saysOf(m)]));
		markup.marks = markup.marks.filter((m) => !gone.has(m.id) || saysOf(m) !== asSent.get(m.id));
		markup.sent = [...markup.sent.filter((s) => !gone.has(s.id)), ...sent].slice(-SENT_KEEP);
		saveMarkup();
		void pruneShots(new Set([...markup.marks, ...markup.sent].map((m) => m.id)));
		if (sent.some((s) => s.agent)) followAgent();
		return { sent: sent.length, failed: marks.length - sent.length, error };
	} finally {
		markup.sending = false;
	}
}

/** Sent notes the agent hasn't finished. */
export const waiting = () => markup.sent.filter((s) => s.agent && s.state !== 'done');

let timer: ReturnType<typeof setTimeout> | null = null;

/** Asks the app where the agent has got to once, and updates the Sent list. */
export async function checkAgent(): Promise<void> {
	const status = markupConfig.send?.status;
	const ids = waiting().map((s) => s.id);
	if (!status || !ids.length) return;
	let found;
	try {
		found = await status(ids);
	} catch {
		return;
	}
	let changed = false;
	for (const s of markup.sent) {
		const f = found[s.id];
		if (!f || (f.state === s.state && f.message === s.message)) continue;
		s.state = f.state;
		s.message = f.message;
		changed = true;
	}
	if (changed) saveMarkup();
}

/** Keeps asking every `every` ms while some sent notes aren't done. Safe to call again. */
export function followAgent(every = 3000) {
	if (timer || !markupConfig.send?.status) return;
	const step = async () => {
		await checkAgent();
		timer = waiting().length ? setTimeout(step, every) : null;
	};
	timer = setTimeout(step, 0);
}

export function stopFollowing() {
	if (timer) clearTimeout(timer);
	timer = null;
}

/** Empties the Sent list. */
export function clearSent() {
	markup.sent = [];
	saveMarkup();
	void pruneShots(new Set(markup.marks.map((m) => m.id)));
}

/** The words for an agent state, as the list shows them. */
export const STATE_LABEL: Record<string, string> = { queued: 'Queued', 'picked up': 'Picked up', fixing: 'Fixing', done: 'Done' };
