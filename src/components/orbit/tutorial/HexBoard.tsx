import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import type { HexCell } from '../../HexGrid';
import { cn } from '../../../lib/utils';
import { letterValue } from '../../../lib/orbit';
import { keyedTiles } from '../../../lib/orbitKeys';
import { TILE_H, TILE_W, boardSize, cellX, cellY } from './geometry';
import '../../../styles/orbit-tutorial.css';

// The game's selection ramp: cooled teal on the first tap to accent on the newest
const RAMP_FROM = [27, 143, 132];
const RAMP_TO = [63, 216, 199];
const trailColor = (i: number, n: number) => {
    const t = n <= 1 ? 1 : i / (n - 1);
    return `rgb(${RAMP_FROM.map((v, k) => Math.round(v + (RAMP_TO[k] - v) * t)).join(',')})`;
};

type HexBoardProps = {
    cells: HexCell[];
    scale?: number;
    selected?: string[];
    ring?: string[];
    pivot?: string | null;
    hint?: string | null;
    // Cells whose tile drops in from above, in drop order
    dropping?: string[];
    offsets?: Map<string, { x: number; y: number }>;
    // Offsets are animating or being dragged, so the ring jiggle yields
    turning?: boolean;
    smooth?: boolean;
    onCell?: (cell: HexCell) => void;
    onPointerDown?: (e: PointerEvent<HTMLDivElement>) => void;
    onPointerMove?: (e: PointerEvent<HTMLDivElement>) => void;
    onPointerUp?: (e: PointerEvent<HTMLDivElement>) => void;
    label?: string;
};

// Without onCell the board is a static picture described by `label`
export function HexBoard({
    cells, scale = 1, selected = [], ring = [], pivot, hint, dropping = [], offsets, turning, smooth,
    onCell, onPointerDown, onPointerMove, onPointerUp, label,
}: HexBoardProps) {
    const { width, height } = boardSize(cells);
    const boardRef = useRef<HTMLDivElement>(null);
    const interactive = !!onCell;

    // Without this, Chrome counts a quick swipe as a fling and swallows the
    // next tap, which here is the first Submit
    useEffect(() => {
        const el = boardRef.current;
        if (!el || !interactive) return;
        const onTouchMove = (e: TouchEvent) => e.preventDefault();
        el.addEventListener('touchmove', onTouchMove, { passive: false });
        return () => el.removeEventListener('touchmove', onTouchMove);
    }, [interactive]);

    const byId = new Map(cells.map(c => [c.id, c]));
    const keyed = keyedTiles(selected, id => {
        const c = byId.get(id)!;
        return [cellX(c) + TILE_W / 2, cellY(c) + TILE_H / 2];
    });

    return (
        <div
            className="tut-board relative shrink-0"
            style={{ width: width * scale, height: height * scale }}
            role={onCell ? 'group' : 'img'}
            aria-label={label}
        >
            <div
                ref={boardRef}
                className={cn('relative', interactive && 'touch-none')}
                style={{ width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
            >
                {cells.map(cell => {
                    const kt = keyed.get(cell.id);
                    const isSelected = !!kt;
                    const style: CSSProperties = { left: cellX(cell), top: cellY(cell), width: TILE_W, height: TILE_H };
                    if (kt) {
                        Object.assign(style, {
                            '--tile': trailColor(kt.k, selected.length),
                            ...(kt.hex ? { '--hex': kt.hex } : null),
                        });
                    }
                    const dropIndex = dropping.indexOf(cell.id);
                    const offset = offsets?.get(cell.id);
                    const Cell = onCell && cell.letter ? 'button' : 'div';
                    return (
                        <Cell
                            key={cell.id}
                            type={Cell === 'button' ? 'button' : undefined}
                            data-tcell={cell.id}
                            data-letter={cell.letter}
                            onClick={onCell && (() => onCell(cell))}
                            aria-label={Cell === 'button' ? `${cell.letter}, ${letterValue(cell.letter)} points` : undefined}
                            aria-pressed={Cell === 'button' ? isSelected || pivot === cell.id : undefined}
                            aria-hidden={onCell ? undefined : true}
                            className={cn(
                                'orbit-cell block',
                                !onCell && 'cursor-default',
                                ring.includes(cell.id) && 'orbit-cell--ring',
                                ring.includes(cell.id) && turning && 'orbit-cell--quiet',
                                pivot === cell.id && 'orbit-cell--pivot',
                                hint === cell.id && 'tut-hint',
                                kt && 'orbit-cell--sel',
                                kt?.isHead && selected.length > 1 && 'orbit-cell--head',
                                cell.isGem && 'orbit-cell--gem'
                            )}
                            style={style}
                        >
                            {kt?.key && (
                                <svg className="orbit-key" viewBox="-10 -10 90 100" aria-hidden="true">
                                    <path d={kt.key} />
                                </svg>
                            )}
                            <span className="orbit-hexbg block" />
                            {cell.letter && (
                                <span
                                    className={cn(
                                        'orbit-tile',
                                        cell.isGem && 'orbit-tile--gem',
                                        isSelected && 'orbit-tile--selected',
                                        dropIndex >= 0 && 'tut-drop'
                                    )}
                                    style={{
                                        animationDelay: dropIndex >= 0 ? `${dropIndex * 110}ms` : undefined,
                                        transform: offset ? `translate(${offset.x}px, ${offset.y}px)` : undefined,
                                        transition: smooth ? 'transform 180ms ease-out' : undefined,
                                    }}
                                >
                                    <span className="orbit-tile__letter">{cell.letter}</span>
                                    <span className="orbit-tile__value">{letterValue(cell.letter)}</span>
                                    {kt && selected.length > 1 && (
                                        <span className={cn('orbit-tile__order', kt.isStart && 'orbit-tile__order--start')}>
                                            {kt.k + 1}
                                        </span>
                                    )}
                                </span>
                            )}
                        </Cell>
                    );
                })}
            </div>
        </div>
    );
}
