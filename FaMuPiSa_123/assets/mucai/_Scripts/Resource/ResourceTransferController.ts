import { _decorator, Component, Node, Collider, ITriggerEvent, Vec3, Enum } from 'cc';
import { StoragePoint } from './StoragePoint';
import { ResourceManager } from './ResourceManager';
import { MaxTip } from '../UI/MaxTip';

const { ccclass, property } = _decorator;

/**
 * 资源转换方向
 */
export enum TransferDirection {
    FromSourceToTarget = 0,   // 从源点转到目标点
    FromTargetToSource = 1,   // 从目标点转到源点
    Bidirectional = 2,        // 双向转换（根据哪边有资源）
}

/**
 * 触发模式
 */
export enum TriggerMode {
    None = 0,           // 不使用触发器
    OnEnter = 1,        // 进入时开始转换
    OnStay = 2,         // 停留时持续转换
    OnExit = 3,         // 离开时开始转换
}

/**
 * 资源操作控制器
 * 用于管理两个 StoragePoint 之间的资源转换
 * 支持 Trigger 触发和手动调用
 */
@ccclass('ResourceTransferController')
export class ResourceTransferController extends Component {

    // ========== 存储点配置 ==========
    @property({ type: StoragePoint, tooltip: "源存储点节点", group: { name: "存储点配置", id: "1" } })
    public sourcePointNode: StoragePoint = null!;

    @property({ type: StoragePoint, tooltip: "目标存储点节点", group: { name: "存储点配置", id: "1" } })
    public targetPointNode: StoragePoint = null!;

    // ========== 转换配置 ==========
    @property({ type: Enum(TransferDirection), tooltip: "资源转换方向", group: { name: "转换配置", id: "2" } })
    public transferDirection: TransferDirection = TransferDirection.FromSourceToTarget;

    @property({ tooltip: "每次转换的资源数量", group: { name: "转换配置", id: "2" } })
    public transferAmount: number = 1;

    @property({ tooltip: "转换间隔时间（秒）", group: { name: "转换配置", id: "2" } })
    public transferInterval: number = 0.1;

    @property({ tooltip: "动画类型（0-6）", group: { name: "转换配置", id: "2" } })
    public animationType: number = 4;

    @property({ tooltip: "资源旋转角度", group: { name: "转换配置", id: "2" } })
    public resourceRotation: Vec3 = new Vec3(0, 0, 0);

    // @property({ tooltip: "贝塞尔曲线高度", group: { name: "转换配置", id: "2" } })
    // public bezierHeight: number = 10;

    @property({ tooltip: "是否循环转换（直到源点为空或目标点满）", group: { name: "转换配置", id: "2" } })
    public loopTransfer: boolean = true;

    // ========== 触发器配置 ==========
    @property({ type: Enum(TriggerMode), tooltip: "触发模式", group: { name: "触发器配置", id: "3" } })
    public triggerMode: TriggerMode = TriggerMode.OnEnter;

    @property({ tooltip: "触发器标签过滤（留空则接受所有）", group: { name: "触发器配置", id: "3" } })
    public triggerTag: string = "";

    @property({ tooltip: "是否在离开时停止转换", group: { name: "触发器配置", id: "3" } })
    public stopOnExit: boolean = true;

    // ========== 回调事件 ==========
    @property({ tooltip: "是否启用转换完成事件", group: { name: "事件配置", id: "4" } })
    public enableCompleteEvent: boolean = true;

    @property({ tooltip: "是否自动开始转换（节点激活时自动启动）", group: { name: "事件配置", id: "4" } })
    public autoStart: boolean = false;

    private _tileNormal: Node = null;
    private _tileLight: Node = null;

    // ========== 私有属性 ==========
    private _sourcePoint: StoragePoint = null!;
    private _targetPoint: StoragePoint = null!;
    private _isTransferring: boolean = false;
    private _transferTimer: number = 0;
    private _triggerActive: boolean = false;
    private _pendingTransfers: number = 0;

    // ========== 生命周期 ==========

    protected onLoad(): void {
        this.initializeStoragePoints();

        this._tileNormal = this.node.getChildByPath("DiTie2/XiaCeng/DiBan1");
        this._tileLight = this.node.getChildByPath("DiTie2/XiaCeng/DiBan2");
        this.setTileLightActive(false);
    }

    protected start(): void {
        this.setupTrigger();

        // 如果配置了自动开始，则立即启动转换
        if (this.autoStart) {
            this.startTransfer();
        }
    }

    protected update(deltaTime: number): void {
        if (this._isTransferring && this._triggerActive) {
            this._transferTimer += deltaTime;

            if (this._transferTimer >= this.transferInterval) {
                this._transferTimer = 0;
                this.executeTransfer();
            }
        }
    }

    protected onDestroy(): void {
        this.removeTriggerListeners();
    }

    // ========== 初始化方法 ==========

    /**
     * 初始化存储点引用
     */
    private initializeStoragePoints(): void {
        if (this.sourcePointNode) {
            this._sourcePoint = this.sourcePointNode.getComponent(StoragePoint);
            if (!this._sourcePoint) {
                console.warn(`ResourceTransferController: 源节点 ${this.sourcePointNode.name} 没有 StoragePoint 组件`);
            }
        }

        if (this.targetPointNode) {
            this._targetPoint = this.targetPointNode.getComponent(StoragePoint);
            if (!this._targetPoint) {
                console.warn(`ResourceTransferController: 目标节点 ${this.targetPointNode.name} 没有 StoragePoint 组件`);
            }
        }
    }

    /**
     * 设置触发器监听
     */
    private setupTrigger(): void {
        if (this.triggerMode === TriggerMode.None) return;

        const collider = this.getComponent(Collider);
        if (collider) {
            collider.on('onTriggerEnter', this.onTriggerEnter, this);
            collider.on('onTriggerStay', this.onTriggerStay, this);
            collider.on('onTriggerExit', this.onTriggerExit, this);
        } else {
            console.warn('ResourceTransferController: 需要 Collider 组件来使用触发器功能');
        }
    }

    /**
     * 移除触发器监听
     */
    private removeTriggerListeners(): void {
        const collider = this.getComponent(Collider);
        if (collider) {
            collider.off('onTriggerEnter', this.onTriggerEnter, this);
            collider.off('onTriggerStay', this.onTriggerStay, this);
            collider.off('onTriggerExit', this.onTriggerExit, this);
        }
    }

    // ========== 触发器回调 ==========

    private onTriggerEnter(event: ITriggerEvent): void {
        if (!this.isValidTrigger(event)) return;

        this.setTileLightActive(true);

        if (this.triggerMode === TriggerMode.OnEnter) {
            this._triggerActive = true;
            this.startTransfer();
        }
    }

    private onTriggerStay(event: ITriggerEvent): void {
        if (!this.isValidTrigger(event)) return;

        if (this.triggerMode === TriggerMode.OnStay) {
            this._triggerActive = true;
            if (!this._isTransferring) {
                this.startTransfer();
            }
        }
    }

    private onTriggerExit(event: ITriggerEvent): void {
        if (!this.isValidTrigger(event)) return;

        this.setTileLightActive(false);

        if (this.triggerMode === TriggerMode.OnExit) {
            this.startTransfer();
        }

        if (this.stopOnExit) {
            this._triggerActive = false;
            this.stopTransfer();
        }
    }

    /**
     * 检查触发器是否有效
     */
    private isValidTrigger(event: ITriggerEvent): boolean {
        if (this.triggerTag === "") return true;
        return event.otherCollider.node.name === this.triggerTag;
    }

    private setTileLightActive(active: boolean): void {
        if (this._tileLight) {
            this._tileLight.active = active;
        }
    }

    // ========== 公开方法（手动调用） ==========

    /**
     * 手动开始资源转换
     * @param transferCount 可选，指定转换数量，不指定则根据配置决定
     */
    public startTransfer(transferCount?: number): void {
        if (!this.canTransfer()) {
            console.log('ResourceTransferController: 无法开始转换（存储点未配置或条件不满足）');
            return;
        }

        this._isTransferring = true;
        this._triggerActive = true;
        this._transferTimer = this.transferInterval; // 立即执行第一次

        if (transferCount !== undefined) {
            this._pendingTransfers = transferCount;
        } else {
            this._pendingTransfers = this.loopTransfer ? -1 : this.transferAmount;
        }

        console.log(`ResourceTransferController: 开始资源转换，待转换数量: ${this._pendingTransfers === -1 ? '持续' : this._pendingTransfers}`);
    }

    /**
     * 手动停止资源转换
     */
    public stopTransfer(): void {
        this._isTransferring = false;
        this._pendingTransfers = 0;
        console.log('ResourceTransferController: 停止资源转换');
    }

    /**
     * 立即转换指定数量的资源
     * @param count 转换数量
     * @param instant 是否瞬间完成（无动画间隔）
     */
    public transferImmediate(count: number = 1, instant: boolean = false): void {
        if (!this.canTransfer()) return;

        if (instant) {
            for (let i = 0; i < count; i++) {
                this.executeTransfer();
            }
        } else {
            this._pendingTransfers = count;
            this._triggerActive = true;
            this._isTransferring = true;
        }
    }

    /**
     * 反转转换方向
     */
    public reverseDirection(): void {
        const temp = this._sourcePoint;
        this._sourcePoint = this._targetPoint;
        this._targetPoint = temp;

        const tempNode = this.sourcePointNode;
        this.sourcePointNode = this.targetPointNode;
        this.targetPointNode = tempNode;

        console.log('ResourceTransferController: 转换方向已反转');
    }

    // ========== 核心转换逻辑 ==========

    /**
     * 检查是否可以进行转换
     */
    private canTransfer(): boolean {
        if (!this._sourcePoint || !this._targetPoint) return false;

        const source = this.getEffectiveSource();
        const target = this.getEffectiveTarget();

        // 检查基本条件：源点有资源，目标点有空间
        if (source.amount <= 0 || !target.hasSpace(1)) return false;

        // 检查资源类型是否匹配：目标点必须接受源点的资源类型
        if (!source.hasCommonTypeWith(target)) {
            console.log('ResourceTransferController: 资源类型不匹配，无法转换');
            return false;
        }

        return true;
    }

    /**
     * 获取有效的源存储点（根据转换方向）
     */
    private getEffectiveSource(): StoragePoint {
        if (this.transferDirection === TransferDirection.FromTargetToSource) {
            return this._targetPoint;
        } else if (this.transferDirection === TransferDirection.Bidirectional) {
            // 双向模式：优先从有资源的一方转向有空间的一方
            if (this._sourcePoint.amount > 0 && this._targetPoint.hasSpace(1)) {
                return this._sourcePoint;
            } else if (this._targetPoint.amount > 0 && this._sourcePoint.hasSpace(1)) {
                return this._targetPoint;
            }
        }
        return this._sourcePoint;
    }

    /**
     * 获取有效的目标存储点（根据转换方向）
     */
    private getEffectiveTarget(): StoragePoint {
        if (this.transferDirection === TransferDirection.FromTargetToSource) {
            return this._sourcePoint;
        } else if (this.transferDirection === TransferDirection.Bidirectional) {
            // 双向模式：优先从有资源的一方转向有空间的一方
            if (this._sourcePoint.amount > 0 && this._targetPoint.hasSpace(1)) {
                return this._targetPoint;
            } else if (this._targetPoint.amount > 0 && this._sourcePoint.hasSpace(1)) {
                return this._sourcePoint;
            }
        }
        return this._targetPoint;
    }

    /**
     * 执行单次资源转换
     */
    private executeTransfer(): void {
        const source = this.getEffectiveSource();
        const target = this.getEffectiveTarget();

        // 检查基本条件
        if (source.amount <= 0 || !target.hasSpace(1)) {
            this.onTransferComplete();
            return;
        }

        // 检查资源类型是否匹配
        // const commonTypes = source.getCommonTypes(target);
        // if (commonTypes.length === 0) {
        //     console.log('ResourceTransferController: 资源类型不匹配，停止转换');
        //     this.onTransferComplete();
        //     return;
        // }

        // 执行资源移动（每次只转换一种资源类型）
        ResourceManager.MoveResource(source, target, false, this.animationType, this.resourceRotation);

        // 更新待转换计数
        if (this._pendingTransfers > 0) {
            this._pendingTransfers--;
            if (this._pendingTransfers === 0) {
                this.onTransferComplete();
            }
        }

        // 发送转换事件
        this.node.emit('resourceTransferred', {
            source: source,
            target: target,
            remaining: source.amount,
            targetAmount: target.amount,
            transferredType: source.resourceType
        });
    }

    /**
     * 转换完成回调
     */
    private onTransferComplete(): void {
        this._isTransferring = false;

        if (this.enableCompleteEvent) {
            this.node.emit('transferComplete', {
                sourceAmount: this._sourcePoint?.amount ?? 0,
                targetAmount: this._targetPoint?.amount ?? 0
            });
        }

        console.log('ResourceTransferController: 资源转换完成');
    }

    // ========== 状态查询 ==========

    /**
     * 是否正在转换
     */
    public get isTransferring(): boolean {
        return this._isTransferring;
    }

    /**
     * 获取源存储点
     */
    public get sourcePoint(): StoragePoint {
        return this._sourcePoint;
    }

    /**
     * 获取目标存储点
     */
    public get targetPoint(): StoragePoint {
        return this._targetPoint;
    }

    /**
     * 获取当前状态信息
     */
    public getStatusInfo(): string {
        const sourceInfo = this._sourcePoint ? `${this._sourcePoint.storageName}(${this._sourcePoint.amount}/${this._sourcePoint.capacity})` : 'N/A';
        const targetInfo = this._targetPoint ? `${this._targetPoint.storageName}(${this._targetPoint.amount}/${this._targetPoint.capacity})` : 'N/A';
        const direction = TransferDirection[this.transferDirection];
        const status = this._isTransferring ? '转换中' : '空闲';

        return `[${status}] ${sourceInfo} --${direction}--> ${targetInfo}`;
    }
}
