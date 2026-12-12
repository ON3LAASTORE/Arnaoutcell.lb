import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface WebGLCapabilitiesReport {
  supported: boolean;
  isSoftwareGl: boolean;
  rendererName: string;
}

export function probeWebGLCapabilities(): WebGLCapabilitiesReport {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true, rendererName: 'ssr' };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);

    if (!gl) {
      return { supported: false, isSoftwareGl: true, rendererName: 'unavailable' };
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererName = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();

    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererName
    );
    return { supported: true, isSoftwareGl, rendererName };
  } catch {
    return { supported: false, isSoftwareGl: true, rendererName: 'error' };
  }
}

export interface StudioGltfLoaderHandle {
  loader: GLTFLoader;
  dispose: () => void;
}

/**
 * Configures a Three.js GLTFLoader with Draco & Meshopt decoders for optional
 * compressed .glb/.gltf product models, plus clean disposal on teardown.
 */
export function createStudioGltfLoader(
  dracoDecoderPath: string = 'https://www.gstatic.com/draco/versioned/decoders/1.5.6/'
): StudioGltfLoaderHandle {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(dracoDecoderPath);

  const loader = new GLTFLoader();
  loader.setDRACOLoader(dracoLoader);
  loader.setMeshoptDecoder(MeshoptDecoder);

  return {
    loader,
    dispose: () => {
      dracoLoader.dispose();
    },
  };
}
