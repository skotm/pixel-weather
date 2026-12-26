// pixel-weather (ピクセル天気) — GPL-3.0 (see LICENSE).
// 風を天気条件と独立した要素として絵に渡す写像のテスト。
import test from 'node:test';
import assert from 'node:assert/strict';
import { pictureWind, windStrength, windXOf } from '../src/conditions.js';
import { pictureHour } from '../src/jma.js';
import { pictureHourOm } from '../src/openmeteo.js';
import { createDay, createScene, paletteAt } from '../src/print/scene.js';

const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test('風速→強さ: 2m/s以下は0、12m/sで1、単調', () => {
  assert.equal(windStrength(null), 0);
  assert.equal(windStrength(undefined), 0);
  assert.equal(windStrength(0), 0);
  assert.equal(windStrength(2), 0);
  near(windStrength(6), 0.4 ** 0.75); // 約0.50
  near(windStrength(12), 1);
  assert.equal(windStrength(20), 1);
  let previous = 0;
  for (let speed = 0; speed <= 15; speed += 0.5) {
    const value = windStrength(speed);
    assert.ok(value >= previous && value <= 1, `${speed}m/s`);
    previous = value;
  }
  // 通常の3〜6m/sで「少し分かる」程度
  assert.ok(windStrength(3) > 0.1 && windStrength(3) < 0.25);
  assert.ok(windStrength(5) > 0.35 && windStrength(5) < 0.45);
});

test('風向→windX: 吹いてくる向きから吹いていく東西成分へ', () => {
  // 度（Open-Meteo）
  near(windXOf(0), 0); // 北風
  near(windXOf(90), -1); // 東風は左へ
  near(windXOf(180), 0); // 南風
  near(windXOf(270), 1); // 西風は右へ
  near(windXOf(45), -Math.SQRT1_2); // 北東
  near(windXOf(225), Math.SQRT1_2); // 南西
  near(windXOf(-90), 1);
  near(windXOf(360), 0);
  // 日本語16方位（気象庁VPFD）
  near(windXOf('北'), 0);
  near(windXOf('東'), -1);
  near(windXOf('南'), 0);
  near(windXOf('西'), 1);
  near(windXOf('北東'), -Math.SQRT1_2);
  near(windXOf('西南西'), Math.cos(Math.PI / 8));
  near(windXOf('北北西'), Math.sin(Math.PI / 8));
  near(windXOf('西の風'), 1);
  // 英語16方位
  near(windXOf('N'), 0);
  near(windXOf('E'), -1);
  near(windXOf('W'), 1);
  near(windXOf('NE'), -Math.SQRT1_2);
  near(windXOf('west'), 1);
  near(windXOf('northwest'), Math.SQRT1_2);
  // 読めない向きは捏造しない
  assert.equal(windXOf(null), 0);
  assert.equal(windXOf(''), 0);
  assert.equal(windXOf('変な向き'), 0);
});

test('pictureWind: 風速が無ければ両方0', () => {
  assert.deepEqual(pictureWind(null, '西'), { wind: 0, windX: 0 });
  assert.deepEqual(pictureWind(1, '西'), { wind: 0, windX: 0 });
  assert.deepEqual(pictureWind(12, '西'), { wind: 1, windX: 1 });
  const north = pictureWind(8, '北');
  assert.ok(north.wind > 0 && north.windX === 0);
});

test('pictureHour: スロットの風を渡し、日別は0、補完は入っていれば使う', () => {
  const slot = {
    hour: 12, temp: 10, weather: '晴れ', windSpeed: 12, windDirection: '西',
    inRange: true, kind: 'slot',
  };
  const shown = pictureHour(slot);
  assert.equal(shown.wind, 1);
  assert.equal(shown.windX, 1);
  assert.equal(shown.condition, 'wind', '晴れ＋強風の condition は現行維持');

  const calm = pictureHour({ ...slot, windSpeed: 4, windDirection: '東' });
  near(calm.wind, windStrength(4));
  assert.equal(calm.windX, -1);
  assert.equal(calm.condition, 'clear');

  const daily = pictureHour({
    hour: 12, temp: 10, weather: '晴れ', weatherCode: 100,
    windSpeed: null, windDirection: null, inRange: false, kind: 'daily',
  });
  assert.equal(daily.wind, 0);
  assert.equal(daily.windX, 0);

  const complemented = pictureHour({
    hour: 3, temp: 8, wmoCode: 0, windSpeed: 12, windDirection: '東',
    inRange: false, kind: 'om',
  });
  assert.equal(complemented.wind, 1);
  assert.equal(complemented.windX, -1);

  const complementedNoWind = pictureHour({
    hour: 3, temp: 8, wmoCode: 0, windSpeed: null, windDirection: null,
    inRange: false, kind: 'om',
  });
  assert.equal(complementedNoWind.wind, 0);
  assert.equal(complementedNoWind.windX, 0);
});

test('pictureHourOm: Open-Meteoの風速・風向（度）を渡す', () => {
  const shown = pictureHourOm({ temp: 10, code: 0, windSpeed: 12, windDirection: 270 });
  assert.equal(shown.wind, 1);
  near(shown.windX, 1);
  const noWind = pictureHourOm({ temp: 10, code: 0 });
  assert.equal(noWind.wind, 0);
  assert.equal(noWind.windX, 0);
});

test('絵のlevels: 風はconditionと独立に立ち、windXは滑らかに遷移する', () => {
  const hours = Array.from({ length: 25 }, (_, hour) => ({
    temp: 10,
    condition: 'clear',
    intensity: 1,
    wind: hour < 12 ? 0 : 1,
    windX: hour < 12 ? -1 : 1,
  }));
  const day = createDay(hours, { sunrise: '6:50', sunset: '16:32' });
  assert.equal(day.levels(6).wind, 0);
  assert.equal(day.levels(18).wind, 1);
  const between = day.levels(11.9);
  assert.ok(between.wind > 0 && between.wind < 1, '風の強さが補間される');
  assert.ok(between.windX > -1 && between.windX < 1, 'windXが符号付きで補間される');
  // 風未指定の時間は従来通り0
  const plain = createDay(
    Array.from({ length: 25 }, () => ({ temp: 10, condition: 'clear', intensity: 1 })),
    { sunrise: '6:50', sunset: '16:32' },
  );
  assert.equal(plain.levels(12).wind, 0);
  assert.equal(plain.levels(12).windX, 0);
});

test('風の粒子: 無風では出ず、西風で出る', () => {
  const render = (hour) => {
    const day = createDay(
      Array.from({ length: 25 }, () => ({ temp: 11, intensity: 1, ...hour })),
      { sunrise: '6:50', sunset: '16:32' },
    );
    const scene = createScene();
    // 粒子の位相が進むよう、少しずつ時刻を進めて描く
    for (let f = 0; f <= 24; f++) {
      scene.render(day, paletteAt(day, 13), { h: 13, t: f / 12, rainT: 0, flash: 0, bolt: null });
    }
    return Uint8Array.from(scene.idx);
  };
  const diff = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
  const calm = render({ condition: 'clear' });
  // wind=0 は無風と同一描画（粒子も筋も出ない）
  assert.equal(diff(calm, render({ condition: 'clear', wind: 0, windX: 1 })), 0);
  // 西風10m/s相当では粒子などで絵が変わる
  const windy = render({ condition: 'clear', wind: windStrength(10), windX: 1 });
  assert.ok(diff(calm, windy) > 50, `差分 ${diff(calm, windy)} セル`);
});

test('手前の草: 風で倒れ、向きで倒れ方が変わる', () => {
  const render = (hour, t) => {
    const day = createDay(
      Array.from({ length: 25 }, () => ({ temp: 11, condition: 'clear', intensity: 1, ...hour })),
      { sunrise: '6:50', sunset: '16:32' },
    );
    const scene = createScene();
    for (let f = 0; f <= 12; f++) {
      scene.render(day, paletteAt(day, 13), { h: 13, t: (t * f) / 12, rainT: 0, flash: 0, bolt: null });
    }
    return Uint8Array.from(scene.idx);
  };
  // 下部（土手と葦のあたり）だけの差分
  const bottomDiff = (a, b) => {
    const width = 276;
    const from = a.length - width * 55;
    let n = 0;
    for (let i = from; i < a.length; i++) if (a[i] !== b[i]) n++;
    return n;
  };
  const calm = render({}, 1);
  const west = render({ wind: windStrength(15), windX: 1 }, 1);
  const east = render({ wind: windStrength(15), windX: -1 }, 1);
  assert.ok(bottomDiff(calm, west) > 100, `西風で草が倒れる: ${bottomDiff(calm, west)} セル`);
  assert.ok(bottomDiff(west, east) > 100, `東風では逆に倒れる: ${bottomDiff(west, east)} セル`);
  // 時間で揺れる（同じ風でも時刻が違えば絵が変わる）
  const later = render({ wind: windStrength(10), windX: 1 }, 2.3);
  const sooner = render({ wind: windStrength(10), windX: 1 }, 1);
  assert.ok(bottomDiff(sooner, later) > 20, `揺れで動く: ${bottomDiff(sooner, later)} セル`);
});
