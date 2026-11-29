/** Holds local intent until confirmed; stale polls cannot undo an in-flight action. */
export class PlaybackIntent<T> {
	private pending: { value: T; deadline: number; revision: number; acknowledged: boolean } | null = null;
	private revision = 0;
	begin(value: T, now = Date.now()): number {
		const revision = ++this.revision;
		this.pending = { value, deadline: now + 8000, revision, acknowledged: false };
		return revision;
	}
	acknowledge(revision: number): void {
		if (this.pending?.revision === revision) this.pending.acknowledged = true;
	}
	fail(revision: number): void {
		if (this.pending?.revision === revision) this.pending = null;
	}
	reconcile(actual: T, now = Date.now()): T {
		if (!this.pending) return actual;
		if ((this.pending.acknowledged && Object.is(actual, this.pending.value)) || now >= this.pending.deadline) {
			this.pending = null;
			return actual;
		}
		return this.pending.value;
	}
	get waiting(): boolean { return this.pending !== null; }
}
