import {
  arrow,
  computePosition,
  flip,
  limitShift,
  offset,
  shift,
  type Padding,
  type Placement,
  type ReferenceElement,
  type VirtualElement,
} from '@floating-ui/dom';

export interface FloatingOverlayOptions {
  placement?: Placement;
  offsetPx?: number;
  padding?: Padding;
  arrowPadding?: number;
  arrowEl?: HTMLElement | null;
}

export interface PointCoords {
  x: number;
  y: number;
}

const DEFAULT_STAGE_PADDING: Padding = {
  top: 68,
  right: 12,
  bottom: 74,
  left: 12,
};

/**
 * Wraps a stage-relative 3D screen anchor `(x, y)` into a `@floating-ui/dom` VirtualElement so
 * Floating UI's `flip`, `shift`, and `arrow` middleware handle viewport clamping and edge flips
 * automatically without manual width/offset arithmetic.
 */
export function createPointVirtualElement(
  stage: HTMLElement,
  point: PointCoords,
): VirtualElement {
  return {
    contextElement: stage,
    getBoundingClientRect(): DOMRect {
      const stageRect = stage.getBoundingClientRect();
      const vx = stageRect.left + point.x;
      const vy = stageRect.top + point.y;
      return {
        x: vx,
        y: vy,
        top: vy,
        right: vx,
        bottom: vy,
        left: vx,
        width: 0,
        height: 0,
        toJSON() {
          return { x: vx, y: vy, top: vy, right: vx, bottom: vy, left: vx, width: 0, height: 0 };
        },
      };
    },
  };
}

/**
 * Positions an absolutely-placed floating element (`hover-tag`, `speech-bubble`, or `view-menu`)
 * relative to either a DOM trigger or a 3D VirtualElement inside `boundaryEl`, flipping cleanly
 * and aligning the optional arrow element.
 */
export async function positionFloatingElement(
  reference: ReferenceElement,
  floatingEl: HTMLElement,
  boundaryEl: HTMLElement,
  options: FloatingOverlayOptions = {},
): Promise<{ x: number; y: number; placement: Placement }> {
  const {
    placement = 'top',
    offsetPx = 14,
    padding = DEFAULT_STAGE_PADDING,
    arrowPadding = 12,
    arrowEl = null,
  } = options;

  const middleware = [
    offset(offsetPx),
    flip({ boundary: boundaryEl, padding }),
    shift({ boundary: boundaryEl, padding, limiter: limitShift() }),
    ...(arrowEl ? [arrow({ element: arrowEl, padding: arrowPadding })] : []),
  ];

  const { x, y, placement: resolvedPlacement, middlewareData } = await computePosition(
    reference,
    floatingEl,
    {
      placement,
      strategy: 'absolute',
      middleware,
    },
  );

  floatingEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  floatingEl.dataset.placement = resolvedPlacement.startsWith('bottom') ? 'bottom' : 'top';

  if (arrowEl && middlewareData.arrow) {
    if (typeof middlewareData.arrow.x === 'number') {
      arrowEl.style.left = `${middlewareData.arrow.x.toFixed(1)}px`;
    }
  }

  return { x, y, placement: resolvedPlacement };
}
