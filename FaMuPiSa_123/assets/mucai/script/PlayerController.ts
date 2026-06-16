import { _decorator, Component, Node, Vec3, Quat, math, SkeletalAnimation, AnimationClip } from 'cc';
import { VirtualJoystick } from './VirtualJoystick';
import { StoragePoint } from '../_Scripts/Resource/StoragePoint';
import { ArrowTipController } from '../_Scripts/ArrowTipController';
const { ccclass, property } = _decorator;

/**
 * 动画名称枚举
 */
export enum AnimationName {
    Idle = 'Idle',
    Run = 'Run',
    IdleCarry = 'Idle_NaHeZi',
    RunCarry = 'Run_NaHeZi',
    Work = 'Work'
}

@ccclass('PlayerController')
export class PlayerController extends Component {

    public static instance: PlayerController = null;

    @property({ type: VirtualJoystick, tooltip: '虚拟摇杆引用' })
    public joystick: VirtualJoystick = null;

    @property({ tooltip: '移动速度' })
    public moveSpeed: number = 20;

    @property({ tooltip: '旋转平滑速度' })
    public rotateSpeed: number = 20;

    @property({ type: SkeletalAnimation, tooltip: '骨骼动画组件' })
    public skeletalAnim: SkeletalAnimation = null;

    @property({ type: AnimationClip, tooltip: '空闲动画' })
    public idleClip: AnimationClip = null;

    @property({ type: AnimationClip, tooltip: '跑步动画' })
    public runClip: AnimationClip = null;

    @property({ type: AnimationClip, tooltip: '拿盒子空闲动画' })
    public idleCarryClip: AnimationClip = null;

    @property({ type: AnimationClip, tooltip: '拿盒子跑步动画' })
    public runCarryClip: AnimationClip = null;

    @property({ type: AnimationClip, tooltip: '工作动画' })
    public workClip: AnimationClip = null;

    @property({ type: Node, tooltip: '木头背包挂载点（用于检测是否携带物品）' })
    public woodBackpackMount: Node = null;

    // --- 临时变量缓存 ---
    private _moveDir: Vec3 = new Vec3();
    private _targetRot: Quat = new Quat();
    private _currentRot: Quat = new Quat();
    private _tempPos: Vec3 = new Vec3();
    private _isMoving: boolean = false;
    private _isWorking: boolean = false;  // 工作状态，阻止动画覆盖
    private _currentClipName: string = '';
    private _woodStoragePoint: StoragePoint = null;
    private _lastCarryingState: boolean = false;

    protected onLoad(): void {
        PlayerController.instance = this;
    }

    start() {
        // 获取木头背包的 StoragePoint
        if (this.woodBackpackMount) {
            this._woodStoragePoint = this.woodBackpackMount.getComponent(StoragePoint);
        }

        // 初始化动画剪辑到组件
        if (this.skeletalAnim) {
            const clips: AnimationClip[] = [];
            if (this.idleClip) clips.push(this.idleClip);
            if (this.runClip) clips.push(this.runClip);
            if (this.idleCarryClip) clips.push(this.idleCarryClip);
            if (this.runCarryClip) clips.push(this.runCarryClip);
            if (this.workClip) clips.push(this.workClip);
            this.skeletalAnim.clips = clips;

            // 初始化携带状态
            this._lastCarryingState = this.isCarryingItems();

            // 播放默认空闲动画（根据携带状态）
            const idleClipName = this._lastCarryingState
                ? (this.idleCarryClip?.name || 'Idle_NaHeZi')
                : (this.idleClip?.name || 'Idle');
            this.playAnimation(idleClipName);
        }
    }

    update(deltaTime: number) {
        ArrowTipController.inst.updateArrowTip(this.node);
        if (!this.joystick) return;

        // 1. 获取输入
        const h = this.joystick.horizontalInput;
        const v = this.joystick.verticalInput;

        // 2. 设置死区
        const isInputActive = Math.abs(h) >= 0.01 || Math.abs(v) >= 0.01;

        // 3. 检查携带状态变化
        const isCarrying = this.isCarryingItems();
        if (isCarrying !== this._lastCarryingState) {
            this._lastCarryingState = isCarrying;
            this.updateAnimation();
        }

        // 4. 更新动画状态（移动状态变化时）
        if (isInputActive !== this._isMoving) {
            this._isMoving = isInputActive;
            this.updateAnimation();
        }

        if (!isInputActive) {
            return;
        }

        // 5. 计算移动方向向量
        this._moveDir.set(h, 0, v);
        this._moveDir.normalize();

        // 6. 处理位移
        Vec3.multiplyScalar(this._tempPos, this._moveDir, this.moveSpeed * deltaTime);
        this.node.setPosition(this.node.position.add(this._tempPos));

        // 7. 处理旋转
        Quat.fromViewUp(this._targetRot, this._moveDir, Vec3.UP);
        this.node.getRotation(this._currentRot);
        const t = Math.min(this.rotateSpeed * deltaTime, 1.0);
        Quat.slerp(this._currentRot, this._currentRot, this._targetRot, t);
        this.node.setRotation(this._currentRot);
    }

    /**
     * 检查是否携带物品
     */
    private isCarryingItems(): boolean {
        // 只检查 StoragePoint 的 amount
        if (this._woodStoragePoint && this._woodStoragePoint.amount > 0) {
            return true;
        }

        return false;
    }

    /**
     * 根据状态更新动画
     */
    private updateAnimation() {
        if (this._isWorking) return;  // 工作状态不覆盖

        const isCarrying = this.isCarryingItems();

        let clipName: string;
        if (this._isMoving) {
            clipName = isCarrying ? (this.runCarryClip?.name || 'Run_NaHeZi') : (this.runClip?.name || 'Run');
        } else {
            clipName = isCarrying ? (this.idleCarryClip?.name || 'Idle_NaHeZi') : (this.idleClip?.name || 'Idle');
        }

        this.playAnimation(clipName);
    }

    /**
     * 播放动画
     */
    public playAnimation(clipName: string) {
        if (!this.skeletalAnim || this._currentClipName === clipName) return;

        this._currentClipName = clipName;
        this.skeletalAnim.crossFade(clipName, 0.2);
    }

    /**
     * 外部调用：刷新动画（背包状态变化时）
     */
    public refreshAnimation() {
        this._lastCarryingState = this.isCarryingItems();
        this.updateAnimation();
    }

    /**
     * 外部调用：播放工作动画
     */
    public playWork() {
        // this._isWorking = true;
        this.playAnimation(this.workClip?.name || 'Work');
    }

    /**
     * 外部调用：停止工作动画
     */
    public stopWork() {
        // this._isWorking = false;
        this.updateAnimation();
    }

    /**
     * 外部调用：强制播放 Idle 动画
     */
    public playIdle() {
        this._isMoving = false;
        this._currentClipName = '';  // 清空当前动画名，确保能切换
        const isCarrying = this.isCarryingItems();
        const clipName = isCarrying ? (this.idleCarryClip?.name || 'Idle_NaHeZi') : (this.idleClip?.name || 'Idle');
        this.playAnimation(clipName);
    }
}