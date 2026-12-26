import { Grade, clamp } from './timeline-model';

// Shared 17³ LUT, red changes fastest in both WebGL and .cube.
export function cube(g: Grade) {
  const out: number[] = [];
  for (let b = 0; b <= 16; b++)
    for (let a = 0; a <= 16; a++)
      for (let r = 0; r <= 16; r++) {
        const rgb = [r / 16, a / 16, b / 16];
        const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2],
          low = (1 - y) ** 2,
          high = y * y,
          mid = 4 * y * (1 - y);
        const sat =
          g['saturation'] * (1 + (g['vibrance'] / 100) * (1 - Math.max(...rgb) + Math.min(...rgb)));
        const shift = [g['temperature'], -g['tint'], -g['temperature']];
        rgb.forEach((v, i) => {
          const channel = 'RGB'[i];
          let n = (y + (v - y) * sat) * 2 ** g['exposure'];
          n =
            (n - 0.5) * g['contrast'] +
            0.5 +
            (low * g['shadows']) / 350 +
            (high * g['highlights']) / 350;
          n +=
            (low * g['low' + channel] +
              mid * g['mid' + channel] +
              high * g['high' + channel] +
              shift[i]) /
            450;
          out.push(clamp(n * (1 - 0.35 * g['fade']) + g['fade'] * 0.18, 0, 1));
        });
      }
  return out;
}
export class ColorEngine {
  source = document.createElement('canvas');
  ctx = this.source.getContext('2d')!;
  private gl: WebGL2RenderingContext | null;
  private program?: WebGLProgram;
  private prior?: Grade;
  private scope = document.createElement('canvas');
  constructor(private canvas: HTMLCanvasElement) {
    this.scope.width = 160;
    this.scope.height = 90;
    const gl = (this.gl = canvas.getContext('webgl2', {
      alpha: false,
      preserveDrawingBuffer: true,
    }));
    if (!gl) return;
    const program = (this.program = gl.createProgram()!);
    function attach(kind: number, code: string) {
      const shader = gl!.createShader(kind)!;
      gl!.shaderSource(shader, code);
      gl!.compileShader(shader);
      if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS))
        throw Error(gl!.getShaderInfoLog(shader) || 'Shader error');
      gl!.attachShader(program, shader);
    }
    attach(
      gl.VERTEX_SHADER,
      `#version 300 es
 out vec2 uv;
 void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}`,
    );
    attach(
      gl.FRAGMENT_SHADER,
      `#version 300 es
 precision highp float;
 uniform highp sampler3D lut;
 uniform sampler2D src;
 uniform vec4 fx;
 in vec2 uv;
 out vec4 pixel;
 vec3 col(vec2 p){return texture(lut,(texture(src,p).rgb*16.+.5)/17.).rgb;}
 void main(){
 vec2 d=1./vec2(textureSize(src,0));vec3 c=col(uv);
 if(fx.x>0.)c+=fx.x*.375*(4.*c-col(uv+vec2(d.x,0))-col(uv-vec2(d.x,0))-col(uv+vec2(0,d.y))-col(uv-vec2(0,d.y)));
 c*=pow(cos(length(uv-.5)*fx.y*1.15),4.);
 c+=fx.z*.095*(fract(sin(dot(uv,vec2(12.9898,78.233))+fx.w)*43758.5453)-.5);
 pixel=vec4(c,1.);
 }`,
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('WebGL program link failed');
    gl.useProgram(program);
    for (const [i, type] of [gl.TEXTURE_2D, gl.TEXTURE_3D].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(type, gl.createTexture());
      gl.texParameteri(type, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(type, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(type, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(type, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.uniform1i(gl.getUniformLocation(program, 'lut'), 1);
  }
  supported() {
    return !!this.gl;
  }
  size(w: number, h: number) {
    if (this.source.width !== w || this.source.height !== h) {
      this.canvas.width = this.source.width = w;
      this.canvas.height = this.source.height = h;
    }
  }
  render(g: Grade, t: number) {
    const gl = this.gl;
    if (!gl) {
      this.canvas.getContext('2d')!.drawImage(this.source, 0, 0);
      return;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (this.prior !== g) {
      const lut = new Uint8Array(cube(g).map((x) => Math.round(x * 255)));
      gl.activeTexture(gl.TEXTURE1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, 17, 17, 17, 0, gl.RGB, gl.UNSIGNED_BYTE, lut);
      this.prior = g;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.source);
    gl.uniform4f(
      gl.getUniformLocation(this.program!, 'fx'),
      g['sharpen'],
      g['vignette'],
      g['grain'],
      t,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  histogram(target: HTMLCanvasElement) {
    const ctx = this.scope.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(this.canvas, 0, 0, 160, 90);
    const data = ctx.getImageData(0, 0, 160, 90).data;
    const bins = Array.from({ length: 4 }, () => new Uint32Array(256));
    for (let i = 0; i < data.length; i += 4) {
      for (let j = 0; j < 3; j++) bins[j][data[i + j]]++;
      bins[3][Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])]++;
    }
    const c = target.getContext('2d')!;
    c.clearRect(0, 0, 256, 90);
    c.globalCompositeOperation = 'lighter';
    bins.forEach((row, j) => {
      c.fillStyle = ['#ff353590', '#25df7180', '#427fff90', '#aaaaaa70'][j];
      row.forEach((n, x) => c.fillRect(x, 90, 1, -Math.min(90, Math.sqrt(n) * 4)));
    });
  }
}
