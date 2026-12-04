import { FreePath, PathNode } from './free-path';
import { Point, Rect } from './rect';

/**
 * Checks for the parts of an outline read from JSON. Each reader is given the field's name, for
 * the error, and a function that makes the error for a missing or invalid field, so every file
 * format reports problems its own way.
 */
export type InvalidField = (field: string) => Error;

/** A rectangle in percent with a positive size that stays inside the area. */
export function readRect(value: unknown, field: string, invalid: InvalidField): Rect {
  if (!isObject(value)) {
    throw invalid(field);
  }
  const rect = {
    x: readPercent(value['x'], `${field}.x`, invalid),
    y: readPercent(value['y'], `${field}.y`, invalid),
    width: readPercent(value['width'], `${field}.width`, invalid),
    height: readPercent(value['height'], `${field}.height`, invalid),
  };
  // A little slack for rounding in rectangles that touch the area's edge.
  const inside = rect.x + rect.width <= 100.001 && rect.y + rect.height <= 100.001;
  if (rect.width <= 0 || rect.height <= 0 || !inside) {
    throw invalid(field);
  }
  return rect;
}

export function readPath(value: unknown, field: string, invalid: InvalidField): FreePath {
  if (!isObject(value) || !Array.isArray(value['nodes']) || typeof value['closed'] !== 'boolean') {
    throw invalid(field);
  }
  return {
    nodes: value['nodes'].map((node, i) => readNode(node, `${field}.nodes[${i}]`, invalid)),
    closed: value['closed'],
  };
}

function readNode(value: unknown, field: string, invalid: InvalidField): PathNode {
  if (
    !isObject(value) ||
    typeof value['smooth'] !== 'boolean' ||
    typeof value['mirrored'] !== 'boolean'
  ) {
    throw invalid(field);
  }
  const node: PathNode = {
    x: readPercent(value['x'], `${field}.x`, invalid),
    y: readPercent(value['y'], `${field}.y`, invalid),
    smooth: value['smooth'],
    mirrored: value['mirrored'],
    handleIn: readPoint(value['handleIn'], `${field}.handleIn`, invalid),
    handleOut: readPoint(value['handleOut'], `${field}.handleOut`, invalid),
  };
  if (value['radius'] !== undefined) {
    const radius = value['radius'];
    if (!isNumber(radius) || radius < 0) {
      throw invalid(`${field}.radius`);
    }
    node.radius = radius;
  }
  return node;
}

function readPoint(value: unknown, field: string, invalid: InvalidField): Point {
  if (!isObject(value) || !isNumber(value['x']) || !isNumber(value['y'])) {
    throw invalid(field);
  }
  return { x: value['x'], y: value['y'] };
}

export function readPercent(value: unknown, field: string, invalid: InvalidField): number {
  if (!isNumber(value) || value < 0 || value > 100) {
    throw invalid(field);
  }
  return value;
}

export function readOneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  field: string,
  invalid: InvalidField,
): T {
  if (!options.includes(value as T)) {
    throw invalid(field);
  }
  return value as T;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
