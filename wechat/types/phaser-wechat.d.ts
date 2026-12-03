/**
 * 原来：wechat 的 tsc 把 "phaser" 指到 phaser-shim.ts。那个文件导出的是一个值，类型位置上的 Phaser.Scene 会报 TS2503。
 * 现在：类型检查改看这份声明。运行时仍由 vite 打 phaser-shim.ts，这里不参与打包。
 * 为什么：253 个错误里 153 个是「找不到命名空间 Phaser」。把命名空间补在声明里，就不用改场景源码，也不用改 shim 的运行时对象。
 */

declare class PhaserLoose {
  constructor(...args: any[]);
  [key: string]: any;
}

declare namespace Phaser {
  const WEBGL: number;
  const CANVAS: number;
  const AUTO: number;
  const HEADLESS: number;
  const VERSION: string;
  class Scene extends PhaserLoose {}
  class Game extends PhaserLoose {}
  namespace GameObjects {
    class Container extends PhaserLoose {}
    class GameObject extends PhaserLoose {}
    class Graphics extends PhaserLoose {}
    class Image extends PhaserLoose {}
    class NineSlice extends PhaserLoose {}
    class Rectangle extends PhaserLoose {}
    class Sprite extends PhaserLoose {}
    class Text extends PhaserLoose {}
  }
  namespace Geom {
    class Rectangle extends PhaserLoose {
      static Contains(...args: any[]): any;
    }
  }
  namespace Input {
    class Pointer extends PhaserLoose {}
  }
  namespace Scale {
    const FIT: string;
    const CENTER_BOTH: string;
    namespace Events {
      const RESIZE: string;
    }
  }
  namespace Scenes {
    namespace Events {
      const UPDATE: string;
    }
  }
  namespace Animations {
    namespace Events {
      const ANIMATION_COMPLETE: string;
      const ANIMATION_UPDATE: string;
    }
  }
  namespace Sound {
    class WebAudioSoundManager extends PhaserLoose {}
  }
  namespace Time {
    class TimerEvent extends PhaserLoose {}
  }
  namespace Tweens {
    class Tween extends PhaserLoose {}
  }
  namespace Types {
    namespace GameObjects {
      namespace Text {
        interface TextStyle {
          [key: string]: any;
        }
      }
    }
    namespace Input {
      interface EventData {
        [key: string]: any;
      }
    }
  }
  namespace Math {
    function Clamp(value: number, min: number, max: number): number;
  }
}

export = Phaser;
export as namespace Phaser;
