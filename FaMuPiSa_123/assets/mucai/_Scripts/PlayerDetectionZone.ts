import { _decorator, Component, Node, Vec3, Collider, ITriggerEvent, Enum, tween, MeshRenderer, color, Color, Material } from 'cc';
import { WoodBackpack } from './WoodBackpack';
import { StoragePoint } from './Resource/StoragePoint';
import { ResourceManager } from './Resource/ResourceManager';
const { ccclass, property } = _decorator;

/**
 * 区域操作类型枚举
 */
export enum ZoneActionType {
    DropWood = 0,           // 放下木头
    CollectWood = 1,        // 收集木头
    RestoreHealth = 2,      // 恢复生命值
    Upgrade = 3,            // 升级
    Store = 4,              // 商店
    Teleport = 5           // 传送
}

/**
 * 玩家检测区域组件
 * 检测玩家是否在区域内且未移动，根据配置执行不同操作
 */
@ccclass('PlayerDetectionZone')
export class PlayerDetectionZone extends Component {
    
    @property({ type: Enum(ZoneActionType), tooltip: "区域操作类型" })
    public actionType: ZoneActionType = ZoneActionType.DropWood;
    
    @property({ tooltip: "玩家停留触发时间（秒）" })
    public triggerDelay: number = 0.1;
    
    @property({ tooltip: "操作执行间隔（秒）" })
    public actionInterval: number = 0.5;
    
    @property({ tooltip: "是否连续执行操作" })
    public continuousAction: boolean = true;
    
    @property({ tooltip: "每次操作的木头数量" })
    public woodCountPerAction: number = 1;
    
    @property({ tooltip: "最大木头堆叠数量（0为无限制）" })
    public maxWoodInZone: number = 50;
    
    @property({ type: Node, tooltip: "木头堆叠区域节点" })
    public woodStackArea: Node = null!;
    
    @property({ tooltip: "木头堆叠层高" })
    public stackLayerHeight: number = 0.2;
    
    @property({ tooltip: "每行最大木头数量" })
    public woodPerRow: number = 5;
    
    @property({ tooltip: "是否显示调试信息" })
    public showDebug: boolean = true;

    @property({ type: Material, tooltip: "材质" })
    public material: Material = null!;

    @property({ type: Material, tooltip: "材质" })
    public material1: Material = null!;

    @property({type: StoragePoint})
    public playerStoragePoint: StoragePoint = null!;
    
    // 私有属性
    public _isPlayerInZone: boolean = false;
    private _playerNode: Node | null = null;
    private _playerController: any = null;

    // private _playerBackpack: WoodBackpack | null = null;

    private _stayTimer: number = 0;
    private _actionTimer: number = 0;
    private _isTriggered: boolean = false;
    private _isActionActive: boolean = false;
    private _currentWoodInZone: number = 0;
    private _woodStackNodes: Node[] = [];

    @property({ type: MeshRenderer, tooltip: "网格渲染器" })
    public meshRenderer: MeshRenderer = null!;
    
    // 事件
    // public onPlayerEnterZone: ((player: Node) => void) | null = null;
    public onPlayerExitZone: ((player: Node) => void) | null = null;
    public onActionTriggered: ((actionType: ZoneActionType) => void) | null = null;
    public onWoodDropped: ((count: number, totalInZone: number) => void) | null = null;

    protected onLoad(): void {
        this.setupCollisionDetection();
        
        // 如果没有设置木头堆叠区域，使用当前节点
        if (!this.woodStackArea) {
            this.woodStackArea = this.node;
        }
    }

    protected update(deltaTime: number): void {
        if (!this._isPlayerInZone || !this._playerNode) return;
        
        // 检查玩家是否移动
        // const isPlayerMoving = this._playerController?.isMoving() || false;
        const isPlayerMoving = false;
        
        if (!isPlayerMoving) {
            // 玩家未移动，累计停留时间
            this._stayTimer += deltaTime;
            
            if (this._stayTimer >= this.triggerDelay && !this._isTriggered) {
                // 触发操作
                this.triggerAction();
                this._isTriggered = true;
                this._isActionActive = true;
            }
            
            // 连续执行操作
            if (this._isActionActive && this.continuousAction) {
                this._actionTimer += deltaTime;
                if (this._actionTimer >= this.actionInterval) {
                    this.executeAction();
                    this._actionTimer = 0;
                }
            }
        } else {
            // 玩家移动了，重置状态
            this.resetTriggerState();
        }
    }

    /**
     * 设置碰撞检测
     */
    private setupCollisionDetection(): void {
        const collider = this.node.getComponent(Collider);
        if (collider) {
            collider.on('onTriggerEnter', this.onPlayerEnter, this);
            collider.on('onTriggerExit', this.onPlayerExit, this);
        } else {
            console.warn('PlayerDetectionZone: 未找到Collider组件');
        }
    }

    /**
     * 玩家进入区域
     */
    private onPlayerEnter(event: ITriggerEvent): void {
        if (this.isPlayerNode(event.otherCollider.node)) {
            this._isPlayerInZone = true;
            this._playerNode = event.otherCollider.node;
            
            // 获取玩家组件
            this._playerController = this._playerNode.getComponent('PlayerController');
            // this._playerBackpack = this._playerNode.getComponent(WoodBackpack) ||
            //                       this._playerNode.getComponentInChildren(WoodBackpack);
            
            this.resetTriggerState();
            // this.onPlayerEnterZone?.(this._playerNode);

            // 获取材质实例并修改颜色
            if (this.meshRenderer) {
                const matInstance = this.meshRenderer.getMaterialInstance(1);
                const matInstance1 = this.meshRenderer.getMaterialInstance(0);
                if (matInstance) {
                    matInstance.setProperty('mainColor', color(0, 255, 0, 255));
                    matInstance1.setProperty('mainColor', color(97, 255, 83, 255));//61FF53
                }
            }

            // this._meshRenderer.material = this.material;
            if (this.showDebug) {
                console.log(`玩家进入${ZoneActionType[this.actionType]}区域`);
            }
        }
    }

    /**
     * 玩家离开区域
     */
    private onPlayerExit(event: ITriggerEvent): void {
        if (this.isPlayerNode(event.otherCollider.node)) {
            this._isPlayerInZone = false;
            this._playerNode = null;
            this._playerController = null;
            // this._playerBackpack = null;
            
            this.resetTriggerState();
            this.onPlayerExitZone?.(event.otherCollider.node);

            // 获取材质实例并恢复颜色
            if (this.meshRenderer) {
                const matInstance = this.meshRenderer.getMaterialInstance(1);
                const matInstance1 = this.meshRenderer.getMaterialInstance(0);
                if (matInstance) {
                    matInstance.setProperty('mainColor', color(255, 255, 255, 255));
                    matInstance1.setProperty('mainColor', color(62, 62, 62, 255)); //3E3E3E
                }
            }

            if (this.showDebug) {
                console.log(`玩家离开${ZoneActionType[this.actionType]}区域`);
            }
        }
    }

    /**
     * 检查节点是否为玩家节点
     */
    private isPlayerNode(node: Node): boolean {
        return node.name.includes('Player') || 
               node.getComponent('PlayerController') !== null ||
               node.parent?.name.includes('Player');
    }

    /**
     * 重置触发状态
     */
    private resetTriggerState(): void {
        this._stayTimer = 0;
        this._actionTimer = 0;
        this._isTriggered = false;
        this._isActionActive = false;
    }

    /**
     * 触发操作
     */
    private triggerAction(): void {
        this.executeAction();
    }

    /**
     * 执行操作
     */
    private executeAction(): void {
        switch (this.actionType) {
            case ZoneActionType.DropWood:
                this.executeDropWood();
                break;
        }
    }

    /**
     * 执行放下木头操作 - 直接移动背包节点版本
     */
    private executeDropWood(): void {
        if (!this.playerStoragePoint) {
            if (this.showDebug) {
                console.log('玩家没有背包组件');
            }
            return;
        }
        
        // for(let i = 0; i < 3; i++){
            ResourceManager.MoveResource(this.playerStoragePoint, this.woodStackArea.getComponent(StoragePoint),  false, 4, new Vec3(0, 0, 0));
        // }
    }
}
