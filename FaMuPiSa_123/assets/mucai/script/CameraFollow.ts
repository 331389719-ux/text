import { _decorator, Component, Node, Vec3 } from 'cc';
const { ccclass, property } = _decorator;

/**
 * 摄像机跟随
 * 让摄像机平滑跟随目标节点移动
 */
@ccclass('CameraFollow')
export class CameraFollow extends Component {

    // 跟随目标
    @property({ type: Node, tooltip: '跟随目标节点（玩家）' })
    public target: Node = null;

    // 摄像机偏移量
    @property({ tooltip: '摄像机相对目标的偏移量' })
    public offset: Vec3 = new Vec3(0, 15, -10);

    // 跟随平滑度（值越大跟随越快）
    @property({ tooltip: '跟随平滑度' })
    public smoothSpeed: number = 5;

    // 是否启用跟随
    @property({ tooltip: '是否启用跟随' })
    public enableFollow: boolean = true;

    // 是否只在X轴跟随
    @property({ tooltip: '是否只在X轴跟随' })
    public followXOnly: boolean = false;

    // 是否只在Z轴跟随
    @property({ tooltip: '是否只在Z轴跟随' })
    public followZOnly: boolean = false;

    // 是否启用边界限制
    @property({ tooltip: '是否启用边界限制' })
    public enableBounds: boolean = false;

    // 最小边界
    @property({ tooltip: '摄像机移动的最小边界（世界坐标）' })
    public minBounds: Vec3 = new Vec3(-Infinity, -Infinity, -Infinity);

    // 最大边界
    @property({ tooltip: '摄像机移动的最大边界（世界坐标）' })
    public maxBounds: Vec3 = new Vec3(Infinity, Infinity, Infinity);

    // 目标位置缓存
    private _targetPosition: Vec3 = new Vec3();

    start() {
        // 初始化摄像机位置
        if (this.target) {
            this.updateCameraPosition(1);
        }
    }

    lateUpdate(deltaTime: number) {
        if (!this.enableFollow || !this.target) return;

        // 更新临时跟随状态
        this._updateTempFollow(deltaTime);

        this.updateCameraPosition(deltaTime);
    }

    /**
     * 更新摄像机位置
     */
    private updateCameraPosition(deltaTime: number) {
        // 获取目标位置
        const targetPos = this.target.worldPosition;

        // 计算目标摄像机位置
        this._targetPosition.set(
            targetPos.x + this.offset.x,
            targetPos.y + this.offset.y,
            targetPos.z + this.offset.z
        );

        // 如果只跟随X轴
        if (this.followXOnly) {
            this._targetPosition.y = this.node.worldPosition.y;
            this._targetPosition.z = this.node.worldPosition.z;
        }

        // 如果只跟随Z轴
        if (this.followZOnly) {
            this._targetPosition.x = this.node.worldPosition.x;
            this._targetPosition.y = this.node.worldPosition.y;
        }

        // 应用边界限制
        if (this.enableBounds) {
            this._targetPosition.x = Math.max(this.minBounds.x, Math.min(this.maxBounds.x, this._targetPosition.x));
            this._targetPosition.y = Math.max(this.minBounds.y, Math.min(this.maxBounds.y, this._targetPosition.y));
            this._targetPosition.z = Math.max(this.minBounds.z, Math.min(this.maxBounds.z, this._targetPosition.z));
        }

        // 平滑跟随
        const currentPos = this.node.worldPosition;
        const lerpFactor = Math.min(1, this.smoothSpeed * deltaTime);
        
        const newPos = new Vec3(
            currentPos.x + (this._targetPosition.x - currentPos.x) * lerpFactor,
            currentPos.y + (this._targetPosition.y - currentPos.y) * lerpFactor,
            currentPos.z + (this._targetPosition.z - currentPos.z) * lerpFactor
        );

        this.node.setWorldPosition(newPos);
    }

    /**
     * 设置跟随目标
     */
    public setTarget(target: Node) {
        this.target = target;
    }

    /**
     * 立即移动到目标位置
     */
    public snapToTarget() {
        if (!this.target) return;

        const targetPos = this.target.worldPosition;
        this.node.setWorldPosition(
            targetPos.x + this.offset.x,
            targetPos.y + this.offset.y,
            targetPos.z + this.offset.z
        );
    }

    /**
     * 设置偏移量
     */
    public setOffset(offset: Vec3) {
        this.offset = offset.clone();
    }

    /**
     * 设置边界
     * @param minBounds 最小边界（世界坐标）
     * @param maxBounds 最大边界（世界坐标）
     */
    public setBounds(minBounds: Vec3, maxBounds: Vec3) {
        this.minBounds = minBounds.clone();
        this.maxBounds = maxBounds.clone();
        this.enableBounds = true;
    }

    /**
     * 清除边界限制
     */
    public clearBounds() {
        this.enableBounds = false;
        this.minBounds.set(-Infinity, -Infinity, -Infinity);
        this.maxBounds.set(Infinity, Infinity, Infinity);
    }

    /**
     * 检查当前摄像机位置是否在边界内
     */
    public isWithinBounds(): boolean {
        if (!this.enableBounds) return true;

        const pos = this.node.worldPosition;
        return pos.x >= this.minBounds.x && pos.x <= this.maxBounds.x &&
               pos.y >= this.minBounds.y && pos.y <= this.maxBounds.y &&
               pos.z >= this.minBounds.z && pos.z <= this.maxBounds.z;
    }

    // ============== 临时目标跟随功能 ==============
    
    // 临时目标相关属性
    private _tempTarget: Node = null;
    private _tempSmoothSpeed: number = 0;
    private _originalTarget: Node = null;
    private _originalSmoothSpeed: number = 0;
    private _tempFollowDuration: number = 0;
    private _tempFollowTimer: number = 0;
    private _isTempFollowing: boolean = false;
    private _tempStayDuration: number = 0;
    private _tempStayTimer: number = 0;
    private _isTempStaying: boolean = false;
    private _isReturning: boolean = false;  // 是否正在返回原始目标
    private _onTempFollowComplete: (() => void) | null = null;

    /**
     * 临时跟随目标
     * @param tempTarget 临时目标节点
     * @param duration 跟随持续时间（秒），到达目标后开始计时
     * @param tempSmoothSpeed 临时平滑速度（可选，不传则使用当前速度）
     * @param onComplete 完成回调
     */
    public followTempTarget(
        tempTarget: Node, 
        duration: number = 2.0, 
        tempSmoothSpeed?: number,
        onComplete?: () => void
    ): void {
        if (!tempTarget) {
            console.warn('[CameraFollow] 临时目标节点为空');
            return;
        }

        // 保存原始状态
        this._originalTarget = this.target;
        this._originalSmoothSpeed = this.smoothSpeed;
        
        // 设置临时状态
        this._tempTarget = tempTarget;
        this._tempStayDuration = duration;
        this._tempStayTimer = 0;
        this._tempSmoothSpeed = tempSmoothSpeed !== undefined ? tempSmoothSpeed : this.smoothSpeed;
        this._onTempFollowComplete = onComplete || null;
        
        // 切换目标和速度
        this.target = tempTarget;
        this.smoothSpeed = this._tempSmoothSpeed;
        
        this._isTempFollowing = true;
        this._isTempStaying = false;
        this._isReturning = false;
        
        console.log(`[CameraFollow] 开始临时跟随: ${tempTarget.name}, 停留时间: ${duration}s, 平滑速度: ${this.smoothSpeed}`);
    }

    /**
     * 检查是否正在临时跟随
     */
    public get isTempFollowing(): boolean {
        return this._isTempFollowing;
    }

    /**
     * 取消临时跟随，立即恢复原始状态
     */
    public cancelTempFollow(): void {
        if (!this._isTempFollowing) return;
        
        this._finishTempFollow();
    }

    /**
     * 开始返回原始目标（只恢复目标，不恢复速度）
     */
    private _startReturning(): void {
        if (this._originalTarget) {
            this.target = this._originalTarget;
        }
        this._isReturning = true;
        this._isTempStaying = false;
        
        console.log('[CameraFollow] 开始返回原始目标');
    }

    /**
     * 完全结束临时跟随（恢复速度并触发回调）
     */
    private _finishTempFollow(): void {
        this.smoothSpeed = this._originalSmoothSpeed;
        
        this._isTempFollowing = false;
        this._isTempStaying = false;
        this._isReturning = false;
        this._tempTarget = null;
        this._tempFollowTimer = 0;
        this._tempStayTimer = 0;
        
        console.log('[CameraFollow] 临时跟随结束，已恢复原始速度');
        
        // 触发回调
        if (this._onTempFollowComplete) {
            this._onTempFollowComplete();
            this._onTempFollowComplete = null;
        }
    }

    /**
     * 在 lateUpdate 中检测临时跟随状态
     */
    private _updateTempFollow(deltaTime: number): void {
        if (!this._isTempFollowing) return;

        // 阶段1: 移动到临时目标
        if (!this._isTempStaying && !this._isReturning) {
            const targetPos = this._tempTarget.worldPosition;
            const cameraTargetPos = new Vec3(
                targetPos.x + this.offset.x,
                targetPos.y + this.offset.y,
                targetPos.z + this.offset.z
            );
            const currentPos = this.node.worldPosition;
            const distance = Vec3.distance(currentPos, cameraTargetPos);
            
            // 当距离足够近时，开始停留计时
            if (distance < 0.5) {
                this._isTempStaying = true;
                console.log('[CameraFollow] 到达临时目标，开始停留计时');
            }
        }
        
        // 阶段2: 停留计时
        if (this._isTempStaying && !this._isReturning) {
            this._tempStayTimer += deltaTime;
            if (this._tempStayTimer >= this._tempStayDuration) {
                this._startReturning();
            }
        }

        // 阶段3: 返回原始目标
        if (this._isReturning && this._originalTarget) {
            const targetPos = this._originalTarget.worldPosition;
            const cameraTargetPos = new Vec3(
                targetPos.x + this.offset.x,
                targetPos.y + this.offset.y,
                targetPos.z + this.offset.z
            );
            const currentPos = this.node.worldPosition;
            const distance = Vec3.distance(currentPos, cameraTargetPos);
            
            // 当返回到原始目标附近时，完成整个流程
            if (distance < 0.5) {
                this._finishTempFollow();
            }
        }
    }
}
