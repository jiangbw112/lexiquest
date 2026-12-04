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
  class Scene extends PhaserLoose {
    // 原来：Scene 只有一条索引签名，`redirectUngraded(this, save)` 因为「没有 scene 这个具名属性」过不了检查。
    // 现在：把 scene 写成至少带 start 的对象，其余成员仍是 any。
    // 为什么：场景里还要 `this.scene.restart/pause`，具名部分只锁 grade-route 真正依赖的那一个调用。
    scene: { start: (key: string, data?: object) => unknown; [key: string]: any };
  }
  class Game extends PhaserLoose {}
  namespace GameObjects {
    class Container extends PhaserLoose {
      // 结算页的渐隐列表收的是 `{ setAlpha }` 结构，facade 只给索引签名就对不上。
      setAlpha: (alpha: number) => unknown;
    }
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
