/* renderer.js: the living field, drawn by one WebGL2 fragment shader.

   Everything is procedural and in world metres, so it holds up at any zoom:
   standing crop (layered noise, drill rows, heads), wind gusts that roll
   pale waves across it, tramlines, laid crop (paler, streaked along the lay
   direction, brighter where the lay lines up with the sun), wall shadows
   cast by the standing crop toward the laid floor, hedgerows with shadows,
   neighbouring fields, drifting cloud shadows, and a time-of-day grade.

   Close up, each crop gets real geometry instead of texture: wheat ears with
   spikelets, barley ears with fanned awns, rape flowers, maize leaf rosettes
   with tassels, grass blades and seed heads, and flattened stalks drawn as
   shaded cylinders lying along the lay. Far away it fades to the statistical
   texture, so there is no shimmer at any zoom.

   The shader itself is js/glsl/field2d.js. Inputs: the lay map (laymap.js),
   the crop (crops.js), the sun (sun.js), the wind (wind.js). */
(function () {
  'use strict';
  var R = CC.renderer = {}, wind = CC.wind;

  var VS = '#version 300 es\n' +
    'in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  var gl, prog, tex, U = {}, uploaded = -1;

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  var CROP_COLOURS = { uCanopy0: 'canopy0', uCanopy1: 'canopy1', uHead: 'head', uLaid0: 'laid0', uLaid1: 'laid1', uStalk: 'stalk', uSoil: 'soil' };
  var CROP_SIZES = { uKind: 'kind', uHeight: 'height', uSpacing: 'spacing', uHeadLen: 'headLen', uHeadW: 'headW', uStalkW: 'stalkW' };

  R.init = function (canvas) {
    R.canvas = canvas;
    gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, CC.glsl.field2d));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (var i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
      var name = gl.getActiveUniform(prog, i).name.replace('[0]', '');
      U[name] = gl.getUniformLocation(prog, name);
    }
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, CC.laymap.SIZE, CC.laymap.SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.uniform1i(U.uLay, 0);
    return true;
  };

  R.draw = function (time) {
    var cam = CC.camera, cv = R.canvas;
    var scale = cv.width / cam.w;
    if (uploaded !== CC.laymap.version) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // only the rectangle that changed since the last frame
      var d = CC.laymap.take('2d');
      if (d) gl.texSubImage2D(gl.TEXTURE_2D, 0, d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0, gl.RGBA, gl.UNSIGNED_BYTE, CC.laymap.pixels(d));
      uploaded = CC.laymap.version;
    }
    gl.viewport(0, 0, cv.width, cv.height);
    var c = CC.crop();
    var lt = CC.sun.lighting(CC.settings.hour, CC.settings.day);
    R.current = lt;
    wind.tick(time);
    gl.uniform2f(U.uRes, cv.width, cv.height);
    gl.uniform2f(U.uOrigin, cam.x, cam.y);
    gl.uniform1f(U.uMpp, cam.mpp / scale);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uField, CC.FIELD);
    gl.uniform2f(U.uWind, wind.dir[0], wind.dir[1]);
    gl.uniform1f(U.uGust, wind.gust);
    gl.uniform1fv(U.uW, wind.numbers); gl.uniform4fv(U.uPush, wind.push);
    gl.uniform1f(U.uNight, lt.night);
    gl.uniform3fv(U.uSun, lt.sun);
    gl.uniform3fv(U.uLight, lt.light);
    gl.uniform3fv(U.uAmb, lt.amb);
    var u;
    for (u in CROP_COLOURS) gl.uniform3fv(U[u], c[CROP_COLOURS[u]]);
    for (u in CROP_SIZES) gl.uniform1f(U[u], c[CROP_SIZES[u]]);
    gl.uniform1f(U.uTram, CC.settings.tramlines === false ? 0 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
})();
