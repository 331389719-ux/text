import { _decorator, Component, Animation } from 'cc';
const { ccclass, property } = _decorator;

/**
 * 动画倒放控制器 - 简化版
 */
@ccclass('AnimationReverse')
export class AnimationReverse extends Component {

    @property(Animation)
    public targetAnimation: Animation = null;

    @property({ tooltip: '动画片段索引（从0开始）' })
    public clipIndex: number = 0;

    @property({ tooltip: '播放速度' })
    public speed: number = 1.0;

    start() {
        if (!this.targetAnimation) {
            this.targetAnimation = this.getComponent(Animation);
        }

        this.playReverse(this.clipIndex);
    }

    /**
     * 正向播放
     */
    public play(index?: number) {
        if (!this.targetAnimation) return;

        const idx = index !== undefined ? index : this.clipIndex;
        const clips = this.targetAnimation.clips;

        if (idx < 0 || idx >= clips.length) return;

        const clipName = clips[idx].name;
        const state = this.targetAnimation.play(clipName);

        if (state) {
            state.speed = Math.abs(this.speed);
            state.time = 0;
        }
    }

    /**
     * 倒放
     */
    public playReverse(index?: number) {
        if (!this.targetAnimation) return;

        const idx = index !== undefined ? index : this.clipIndex;
        const clips = this.targetAnimation.clips;

        if (idx < 0 || idx >= clips.length) return;

        const clipName = clips[idx].name;
        const state = this.targetAnimation.getState(clipName);

        if (!state) {
            this.targetAnimation.play(clipName);
        }

        const animState = this.targetAnimation.getState(clipName);
        if (animState) {
            animState.speed = -Math.abs(this.speed);
            animState.time = animState.duration;
            this.targetAnimation.play(clipName);
        }
    }
}
