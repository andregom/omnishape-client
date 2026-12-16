import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { addGlassFresnel } from '../ui/scene/cardGlass';
import { cardMaterialsFor } from '../ui/scene/cardMaterials';
import { GLASS } from '../ui/scene/cardStyle';
import { addAtlasUv } from '../ui/scene/iconAtlas';

describe('card materials: shared, so their shaders compile once', () => {
  it('the same environment gives the very same materials (a remount reuses them)', () => {
    const env = new THREE.Texture();
    const a = cardMaterialsFor(env);
    expect(cardMaterialsFor(env)).toBe(a);
    expect(cardMaterialsFor(env).glass).toBe(a.glass); // one stable array: R3F `args` compare by reference
    expect(cardMaterialsFor(new THREE.Texture())).not.toBe(a);
  });

  it('keeps the approved glass look (spec visual-language F1–F3)', () => {
    const env = new THREE.Texture();
    const { backBorder, glass, face } = cardMaterialsFor(env);
    const [cap, rim] = glass;

    expect(backBorder).toMatchObject({ transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false, polygonOffset: true });
    expect([backBorder.polygonOffsetFactor, backBorder.polygonOffsetUnits]).toEqual([-1, -4]);

    expect(cap).toMatchObject({ transparent: true, opacity: 0.12, roughness: 0.06, metalness: 0, envMap: env, envMapIntensity: GLASS.capEnv, depthWrite: false });
    expect(cap.color.getHexString()).toBe(new THREE.Color('#3a4660').getHexString());

    // the rim adds its reflections and writes depth (law F2), with the Fresnel silhouette
    expect(rim).toMatchObject({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: true, envMap: env, envMapIntensity: GLASS.edgeEnv });
    expect(rim).toMatchObject({ roughness: 0.05, metalness: 0, specularIntensity: 0.35, clearcoat: 0.15, clearcoatRoughness: 0.04 });
    expect(rim.onBeforeCompile).toBe(addGlassFresnel);
    expect(rim.color.getHexString()).toBe(new THREE.Color('#0a0f1c').getHexString());

    expect(face).toMatchObject({ emissiveIntensity: 0.75, roughness: 0.42, metalness: 0.15, envMap: env, envMapIntensity: GLASS.faceEnv });
    expect(face).toMatchObject({ transparent: true, alphaTest: 0.05, depthWrite: true });
    expect(face.onBeforeCompile).toBe(addAtlasUv);
    expect(face.emissive.getHexString()).toBe('ffffff');
  });
});
