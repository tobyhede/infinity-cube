import { expect, it } from 'vitest';
import { panBesideDrawer } from '../src/pan-beside-drawer';

const canvas = { left: 0, top: 0, right: 500, bottom: 400 };
const resource = { left: 20, top: 10, right: 140, bottom: 160 };
const toolbar = { left: 0, top: -25, right: 140, bottom: 5 };

it('brings the toolbar below the canvas edge when the Resource is already visible', () => {
  const drawer = { ...canvas, left: 200 };
  expect(panBesideDrawer(canvas, drawer, 'right', resource, toolbar)).toEqual({ x: 0, y: 25 });
});

it('leaves the camera alone when the drawer fills the canvas', () => {
  expect(panBesideDrawer(canvas, canvas, 'left', resource, toolbar)).toEqual({ x: 0, y: 0 });
  expect(panBesideDrawer(canvas, canvas, 'right', resource, toolbar)).toEqual({ x: 0, y: 0 });
});
