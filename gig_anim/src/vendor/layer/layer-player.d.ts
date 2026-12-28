/** Start the interpreter with the content of layer.wasm.gz (or layer.wasm). Needed once per page. */
export declare function startLayer(interpreter: ArrayBuffer): Promise<void>;
export interface PictureOptions {
    /**
     * Values that replace what the picture's functions of the same names return:
     * {lines: […]} for `fn lines() = …`. Those it doesn't have are ignored.
     */
    data?: Record<string, unknown>;
    /** The time to show, in seconds. By default it runs by itself, and starts again after the picture's duration. */
    time?: () => number;
    /** Told why frames fail (the last good one stays), and '' when they work again. */
    onProblem?: (problem: string) => void;
}
export interface PlayingPicture {
    /** Go on with other data. */
    update(data: Record<string, unknown>): void;
    /** Stop and leave the box. */
    stop(): void;
}
/**
 * Play a .layer program that returns scene({…}), as large as fits in the box,
 * which must be positioned. startLayer must be done. Throws if the source can't
 * be read.
 */
export declare function playPicture(box: HTMLElement, source: string, options?: PictureOptions): PlayingPicture;
