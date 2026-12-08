import type { WeatherSymbol } from '../flight/atmosphere';

/** Canvas paths keep the symbols consistent in films rendered on Android, iOS and desktop. */
export function drawWeatherIcon(ctx: CanvasRenderingContext2D, icon: WeatherSymbol, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#d6f1ed';
  if (icon === 'sun' || icon === 'partly') {
    ctx.save();
    if (icon === 'partly') {
      ctx.translate(0.5, 0.1);
      ctx.scale(0.67, 0.67);
    }
    ctx.strokeStyle = '#ffdb83';
    ctx.beginPath();
    ctx.arc(12, 12, 4.2, 0, Math.PI * 2);
    for (let ray = 0; ray < 8; ray += 1) {
      const a = ray * Math.PI / 4;
      ctx.moveTo(12 + Math.cos(a) * 7, 12 + Math.sin(a) * 7);
      ctx.lineTo(12 + Math.cos(a) * 9.5, 12 + Math.sin(a) * 9.5);
    }
    ctx.stroke();
    ctx.restore();
  }
  if (icon === 'moon') {
    ctx.beginPath();
    ctx.moveTo(17, 18);
    ctx.bezierCurveTo(8, 24, 1, 10, 10, 5);
    ctx.bezierCurveTo(8, 11, 12, 18, 17, 18);
    ctx.stroke();
  }
  if (icon !== 'sun' && icon !== 'moon') {
    ctx.beginPath();
    ctx.moveTo(6, 15.5);
    ctx.bezierCurveTo(1, 15.5, 1.5, 8, 6.7, 8.5);
    ctx.bezierCurveTo(7.5, 2.5, 16, 2, 17.6, 8.5);
    ctx.bezierCurveTo(23.5, 7.6, 24, 15.5, 18.7, 15.5);
    ctx.closePath();
    ctx.fillStyle = '#203b3a';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    if (icon === 'rain' || icon === 'snow') {
      for (const drop of [7, 12, 17]) {
        ctx.moveTo(drop, 19);
        ctx.lineTo(drop - (icon === 'rain' ? 1.5 : 0), icon === 'rain' ? 22 : 19.5);
      }
    } else if (icon === 'storm') {
      ctx.strokeStyle = '#ffdb83';
      ctx.moveTo(13, 15);
      ctx.lineTo(10, 19);
      ctx.lineTo(13.5, 19);
      ctx.lineTo(11, 23);
    } else if (icon === 'fog') {
      ctx.moveTo(5, 19);
      ctx.lineTo(19, 19);
      ctx.moveTo(8, 22);
      ctx.lineTo(16, 22);
    }
    ctx.stroke();
  }
  ctx.restore();
}
