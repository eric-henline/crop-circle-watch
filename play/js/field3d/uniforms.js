/* uniforms.js: every value the 3D shaders share, in one object. Materials take
   the whole object; three.js uploads only what a shader really uses. */
import * as THREE from './three.js';
const CC = window.CC;

export function createUniforms() {
  const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
  const v2 = (x = 0, y = 0) => ({ value: new THREE.Vector2(x, y) });
  const num = (x = 0) => ({ value: x });
  return {
    // the field, and where the camera is looking at it
    uLay: { value: null }, uField: num(CC.FIELD), uTram: num(1), uFocus: v2(), uNearR: num(0), uEye: v3(), uFarR: num(0), uFarDense: num(1),
    // the tools' guides, drawn on a patch of ground: corner x, y and width
    uGuide: { value: null }, uGuideRect: v3(),
    // the crop (applyCrop in view.js)
    uHeight: num(0.9), uSpacing: num(0.07), uStalkW: num(0.006), uHeadW: num(0.016), uHeadLen: num(0.09),
    uNod: num(0.3), uAwn: num(0), uForm: num(0),
    uCanopy0: v3(), uCanopy1: v3(), uHead: v3(), uLaid0: v3(), uLaid1: v3(), uStalk: v3(), uSoil: v3(),
    // the wind
    uTime: num(0), uGust: num(0.5), uWind: v2(1, 0), uW: { value: CC.wind.numbers }, uPush: { value: CC.wind.push }, uWindMap: { value: null }, uShadeMap: { value: null },
    // the light and the sky
    uSunDir: v3(0, 1, 0), uSunCol: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uNight: num(0),
    uCover: num(0.5), uCloudA: { value: null }, uCloudB: { value: null }, uCloudK: num(0), uBake: num(0), uAge: v2(),
  };
}
