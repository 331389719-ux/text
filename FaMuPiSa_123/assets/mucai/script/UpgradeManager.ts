import { _decorator, Camera, Component, find, Node, tween, Vec3, SkeletalAnimation, Animation, Material, MeshRenderer } from 'cc';
import { AutoConveyor } from './AutoConveyor';
import { PeelingMachine } from './PeelingMachine';
import { ChippingMachine } from './ChippingMachine';
import { CameraFollow } from './CameraFollow';
import { VirtualJoystick } from './VirtualJoystick';
import { AnalyticsManager } from '../_Scripts/AnalyticsManager';
import { SuperHTML } from '../_Scripts/SuperHTML';
const { ccclass, property } = _decorator;

/**
 * 升级状态枚举
 */
export enum UpgradeState {
    Locked = 0,      // 未解锁
    Available = 1,   // 可解锁（满足前置条件）
    Unlocking = 2,   // 解锁中（正在填充金币）
    Unlocked = 3     // 已解锁
}

/**
 * 升级管理器
 * 管理游戏的升级流程和解锁系统
 */
@ccclass('UpgradeManager')
export class UpgradeManager extends Component {

    public static instance: UpgradeManager = null;

    @property({ type: Node, tooltip: "玩家节点" })
    playerNode: Node = null;

    @property({ type: Node, tooltip: "主摄像机节点" })
    mainCamera: Node = null;

    @property({ type: Node, tooltip: "升级区域1（资源→去皮机履带）" })
    unlockZone1: Node = null;

    @property({ type: Node, tooltip: "升级区域2（去皮机→切割机履带）" })
    unlockZone2: Node = null;

    @property({ type: Node, tooltip: "升级区域3（新区域解锁）" })
    unlockZone3: Node = null;

    @property({ type: Node, tooltip: "履带1节点（资源→去皮机）" })
    conveyor1: Node = null;

    @property({ type: Node, tooltip: "履带2节点（去皮机→切割机）" })
    conveyor2: Node = null;

    @property({ type: Node, tooltip: "新区域节点" })
    newRegion: Node = null;

    @property({ type: Node, tooltip: "需要激活的节点" })
    activeNodes: Node[] = [];
    @property({ type: Node, tooltip: "需要禁用的节点" })
    disableNodes: Node[] = [];

    @property({ type: Node, tooltip: "需要激活的节点" })
    activeNodesNoScale: Node[] = [];

    @property({ type: Node, tooltip: "木材资源点节点（用于升级1镜头引导）" })
    woodSpawnAreaNode: Node = null;


    @property({ tooltip: "升级1所需金币" })
    upgrade1Cost: number = 50;

    @property({ tooltip: "升级2所需金币" })
    upgrade2Cost: number = 100;

    @property({ tooltip: "升级3所需金币" })
    upgrade3Cost: number = 200;

    @property({ tooltip: "镜头移动时间（秒）" })
    cameraMoveTime: number = 1.5;

    @property({ tooltip: "镜头停留时间（秒）" })
    cameraStayTime: number = 1.0;

    // @property({ tooltip: "镜头拉远时额外增加的FOV" })
    cameraFovIncrease: number = 0;

    @property({ tooltip: "镜头移动到目标点时额外抬高的高度" })
    cameraHeightIncrease: number = 0;

    @property({ type: Node, tooltip: "切割机节点（用于启用自动输入）" })
    chippingMachineNode: Node = null;

    @property({ type: Node, tooltip: "去皮机节点（用于镜头引导）" })
    peelingMachineNode: Node = null;

    @property({ type: Node, tooltip: "售货员位置" })
    sellerTargetPos: Node = null;

    @property({ type: Node, tooltip: "" })
    upgradeTargetPos: Node = null;

    @property({ type: Material })
    beltMat: Material = null;

    @property({ type: [MeshRenderer] })
    belts: MeshRenderer[] = [];

    // 私有属性
    private _upgradeStates: UpgradeState[] = [
        UpgradeState.Locked,
        UpgradeState.Locked,
        UpgradeState.Locked
    ];
    private _firstFlowCompleted: boolean = false;
    private _manualDeliveryCompleted: boolean = false;
    private _firstBackpackFullGuided: boolean = false;
    private _initialCameraOffset: Vec3 = new Vec3();
    private _cameraFovBeforeMove: number | null = null;

    private eventSended: boolean = false;
    private eventSended2: boolean = false;

    onLoad() {
        UpgradeManager.instance = this;
    }

    start() {
        // 监听木材背包满载事件
        if (this.playerNode) {
            const playerBackpack = this.playerNode.getComponent('PlayerBackpack');
            if (playerBackpack) {
                (playerBackpack as any).onBackpackFull = () => this.onFirstBackpackFull();
            }
        }

        // 初始隐藏所有升级区域和履带
        this.hideAllUpgrades();

        // 设置升级区域回调
        this.setupUnlockZones();

        // 保存初始摄像机偏移
        if (this.mainCamera && this.playerNode) {
            const cameraPos = this.mainCamera.worldPosition;
            const playerPos = this.playerNode.worldPosition;
            const cameraFollow = this.mainCamera.getComponent(CameraFollow);

            if (cameraFollow) {
                this._initialCameraOffset.set(
                    cameraFollow.offset.x,
                    cameraFollow.offset.y,
                    cameraFollow.offset.z
                );
                return;
            }

            this._initialCameraOffset.set(
                cameraPos.x - playerPos.x,
                cameraPos.y - playerPos.y,
                cameraPos.z - playerPos.z
            );
        }
    }

    /**
     * 第一次背包满载时的引导
     */
    private onFirstBackpackFull() {
        if (this._firstBackpackFullGuided) return;
        this._firstBackpackFullGuided = true;

        // 移动镜头到去皮机
        if (this.peelingMachineNode) {
            let machineModel = this.peelingMachineNode.getChildByPath('去皮机器/去皮机器');
            if (!machineModel) {
                machineModel = this.peelingMachineNode.getChildByName('去皮机器');
            }
            const targetPos = machineModel ? machineModel.worldPosition : this.peelingMachineNode.worldPosition;

            // this.moveCameraTo(targetPos, () => {
            //     // 引导完成
            // });
        }
    }

    /**
     * 隐藏所有升级相关节点
     */
    private hideAllUpgrades() {
        if (this.unlockZone1) this.unlockZone1.active = false;
        if (this.unlockZone2) this.unlockZone2.active = false;
        if (this.unlockZone3) this.unlockZone3.active = false;
        if (this.conveyor1) this.conveyor1.active = false;
        if (this.conveyor2) this.conveyor2.active = false;
        if (this.newRegion) this.newRegion.active = false;
    }

    /**
     * 设置解锁区域回调
     */
    private setupUnlockZones() {
    }

    /**
     * 通知：首次流程完成（玩家收集了第一批金币）
     * 由 VehicleScheduler 调用
     */
    public onFirstFlowCompleted() {
        if (this._firstFlowCompleted) return;
        this._firstFlowCompleted = true;

        console.log('UpgradeManager: 首次流程完成，准备显示升级区域');

        // 延迟后触发升级引导
        this.scheduleOnce(() => {
            this.startUpgrade1Guide();
        }, 1.5);
    }

    /**
     * 开始升级1引导
     * 步骤：1. 镜头移动到木材资源前方 2. 显示解锁区域1
     */
    private startUpgrade1Guide() {
        if (this._upgradeStates[0] !== UpgradeState.Locked) return;

        this._upgradeStates[0] = UpgradeState.Available;
        console.log('UpgradeManager: 开始升级1引导');

        // 确定镜头目标位置：优先使用木材资源点，否则使用解锁区域
        const cameraTarget = this.unlockZone1.worldPosition;
        // const cameraTarget = this.woodSpawnAreaNode ? this.woodSpawnAreaNode.worldPosition :
        //     (this.unlockZone1 ? this.unlockZone1.worldPosition : null);

        if (!cameraTarget) {
            console.warn('UpgradeManager: 没有配置镜头目标位置');
            return;
        }

        // 移动镜头到木材资源前方位置
        // this.moveCameraTo(cameraTarget, () => {
        //     // 镜头到达后显示解锁区域1
        // }, () => {
        //     if (this.unlockZone1) {
        //         console.log('UpgradeManager: 解锁区域1已显示');
        //     }
        // });
    }

    /**
     * 升级1解锁完成
     * 激活履带1，开始自动传送木材到去皮机
     */
    public onUpgrade1Unlocked() {
        this._upgradeStates[0] = UpgradeState.Unlocked;
        console.log('UpgradeManager: 升级1完成');

        if (!this.eventSended) {
            // AnalyticsManager.trackEvent(AnalyticsEvent.CHALLENGE_PASS_75);
            this.eventSended = true;
        }

        const cameraTarget = this.unlockZone1.worldPosition;
        this.moveCameraTo(cameraTarget, () => {
            // 镜头到达后显示解锁区域1
        }, () => {
            if (this.unlockZone1) {
                console.log('UpgradeManager: 解锁区域1已显示');
            }
        });

        // 显示并启动履带1（物理传送木材）
        if (this.conveyor1) {
            this.conveyor1.active = true;
            const belt = this.conveyor1.getComponent(AutoConveyor);
            if (belt) {
                belt.startConveyor();
                console.log('UpgradeManager: 履带1已启动');
            } else {
                console.warn('UpgradeManager: conveyor1 节点上没有找到 AutoConveyor 组件');
            }
        }

        // 启用去皮机自动模式
        if (this.peelingMachineNode) {
            const peeling = this.peelingMachineNode.getComponent(PeelingMachine);
            if (peeling) {
                peeling.enableAutoMode();
                console.log('UpgradeManager: 去皮机已切换为自动模式');
            }
        }

        // 延迟后开始升级2引导
        this.scheduleOnce(() => {
            this.startUpgrade2Guide();
        }, 2);
    }

    /**
     * 开始升级2引导
     */
    private startUpgrade2Guide() {
        if (this._upgradeStates[1] !== UpgradeState.Locked) return;

        this._upgradeStates[1] = UpgradeState.Available;

        // // 移动镜头到解锁区域
        // this.moveCameraTo(this.unlockZone2.worldPosition, () => {
        //     // 等待玩家操作
        // }, () => {
        // 镜头到达后显示解锁区域2
        this.unlockZone2.scale.set(0.001, 0.001, 0.001);
        this.unlockZone2.active = true;
        tween(this.unlockZone2)
            .to(0.3, { scale: new Vec3(1, 1, 1) })
            .start();
        // });
    }

    /**
     * 升级2解锁完成
     */
    public onUpgrade2Unlocked() {
        this._upgradeStates[1] = UpgradeState.Unlocked;
        console.log('UpgradeManager: 升级2完成');

        if (!this.eventSended2) {
            AnalyticsManager.instance.onLevelProgress50();
            this.eventSended2 = true;
        }

        // 显示并启动履带2
        if (this.conveyor2) {
            this.conveyor2.active = true;
            const belt = this.conveyor2.getComponent(AutoConveyor);
            if (belt) {
                belt.startConveyor();
                console.log('UpgradeManager: 履带2已启动');
            }
        }

        // 启用切割机自动模式
        if (this.chippingMachineNode) {
            const chippingMachine = this.chippingMachineNode.getComponent(ChippingMachine);
            if (chippingMachine) {
                chippingMachine.enableAutoMode();
                console.log('UpgradeManager: 切割机已切换为自动模式');
            }
        }

        // 延迟后开始升级3引导
        this.scheduleOnce(() => {
            this.startUpgrade3Guide();
        }, 2);
    }

    /**
     * 通知：玩家手动完成木片运送
     */
    public onManualDeliveryCompleted() {
        if (this._manualDeliveryCompleted) return;
        if (this._upgradeStates[0] !== UpgradeState.Unlocked) return;
        if (this._upgradeStates[1] !== UpgradeState.Unlocked) return;

        this._manualDeliveryCompleted = true;

        // 延迟后开始升级3引导
        this.scheduleOnce(() => {
            this.startUpgrade3Guide();
        }, 2);
    }

    /**
     * 开始升级3引导
     */
    private startUpgrade3Guide() {
        if (this._upgradeStates[2] !== UpgradeState.Locked) return;

        this._upgradeStates[2] = UpgradeState.Available;

        // this.moveCameraTo(this.unlockZone3.worldPosition, () => {
        //     // 等待玩家操作
        // }, () => {
        //     this.unlockZone3.scale.set(0.001, 0.001, 0.001);
        //     this.unlockZone3.active = true;
        //     tween(this.unlockZone3)
        //     .to(0.3, { scale: new Vec3(1, 1, 1) })
        //     .start();
        // });
    }

    /**
     * 升级3解锁完成
     */
    public onUpgrade3Unlocked() {
        this._upgradeStates[2] = UpgradeState.Unlocked;
        console.log('UpgradeManager: 升级3完成');

        // 隐藏解锁区域
        if (this.unlockZone3) {
            this.unlockZone3.active = false;
        }

        this.showNewRegion();
    }

    public onUpgradeUnlockSpeed() {

        this.cameraFovIncrease = 10;

        this.moveCameraTo(this.playerNode.worldPosition, () => { }, () => {
            this.node.getChildByName("upgrade").active = true;
            // 履带加速
            if (this.conveyor1) {
                const belt1 = this.conveyor1.getComponent(AutoConveyor);
                if (belt1) {
                    belt1.setSpeedMultiplier(4);
                }
            }
            if (this.conveyor2) {
                const belt2 = this.conveyor2.getComponent(AutoConveyor);
                if (belt2) {
                    belt2.setSpeedMultiplier(4);
                }
            }

            const belt = find("CJ/传送带").getComponent(Animation);
            belt.getState(belt.defaultClip.name).speed = 1.7;
            this.applySpeedUpgradeBeltMaterial();

            const chippingMachine = this.chippingMachineNode?.getComponent(ChippingMachine);
            if (chippingMachine) {
                chippingMachine.spawnPointStayDuration = 0.1;
            }
        }
            , 1, 2, true
        );
    }

    private applySpeedUpgradeBeltMaterial() {
        if (!this.beltMat) {
            return;
        }

        for (const belt of this.belts) {
            if (!belt) {
                continue;
            }

            belt.setMaterial(this.beltMat, 1);
        }
    }

    public onUpgradeUnlockSeller() {
        const seller = find("Seller");
        const sellerAnimation = seller.getComponentInChildren(SkeletalAnimation);

        console.log("Seller Animation", sellerAnimation)

        // tween(seller)
        // .call(() => {
        //     sellerAnimation.play("Walk");
        //     console.log("Seller Play walk Animation!");
        // })
        // .to(2, { worldPosition: this.sellerTargetPos.worldPosition })
        // .call(() =>{
        //     sellerAnimation.play(sellerAnimation.clips[2].name);
        //     seller.getComponent(SellerController).state = SellerState.Selling;
        // })
        // .start();
    }


    /**
     * 显示新区域
     */
    public showNewRegion() {

        this.cameraFovIncrease = 10;

        if (this._upgradeStates[2] !== UpgradeState.Unlocked) return;
        if (!this.newRegion || this.newRegion.active) return;

        AnalyticsManager.instance.onLevelComplete();

        find("Canvas/JoystickContainer").getComponent(VirtualJoystick).close = true;

        // 移动镜头到新区域
        this.moveCameraTo(this.newRegion.worldPosition, () => {
            // 新区域引导完成
            this.scheduleOnce(() => {
                // find("Canvas/EndPanel").active = true;
                find("Canvas/JoystickContainer").getComponent(VirtualJoystick).close = true;
                // AnalyticsManager.instance.onLevelComplete();
                // AnalyticsManager.instance.onShowEndCard();
                // SuperHTML.game_end();
            }, 1);
        }, () => {
            this.newRegion.active = true;
            tween(this.node)
                .call(() => {
                    this.disableNodes.forEach(
                        node => {
                            console.log("disable node", node.name);
                            tween(node).to(0.3, { scale: new Vec3(0, 0, 0) }).start();
                            node.active = false;
                        });
                })
                .delay(0.1)
                .call(() => {
                    this.activeNodes.forEach(
                        node => {
                            node.setScale(0, 0, 0);
                            node.active = true;
                            tween(node).to(0.3, { scale: new Vec3(1, 1, 1) }).start();
                        });
                    this.activeNodesNoScale.forEach(
                        node => {
                            node.active = true;
                        });

                    this.node.active = false;
                })
                .start();
        }, this.cameraMoveTime, 15, true);
    }

    public moveCameraToTarget(
        targetNode: Node,
        duration: number,
        delayTime?: number,
        onComplete?: () => void,
        onComplete1?: () => void,
        increaseFov: boolean = false
    ) {
        if (!targetNode) {
            onComplete?.();
            return;
        }

        this.moveCameraTo(targetNode.worldPosition, onComplete, onComplete1, duration, delayTime, increaseFov);
    }

    /**
     * 移动镜头到目标位置
     */
    private moveCameraTo(
        targetPos: Vec3,
        onComplete?: () => void,
        onComplete1?: () => void,
        durationTime?: number,
        delayTime?: number,
        increaseFov: boolean = false
    ) {
        if (!this.mainCamera || !this.playerNode) {
            onComplete?.();
            return;
        }

        this.mainCamera.getComponent(CameraFollow).enabled = false;

        // 禁用玩家控制并播放 Idle 动画
        const playerController = this.playerNode.getComponent('PlayerController');
        if (playerController) {
            (playerController as any).enabled = false;
            if ((playerController as any).playIdle) {
                (playerController as any).playIdle();
            }
        }

        const startPos = this.mainCamera.worldPosition.clone();

        // 计算摄像机与玩家的相对偏移
        const playerPos = this.playerNode.worldPosition;
        const cameraOffset = new Vec3(
            startPos.x - playerPos.x,
            startPos.y - playerPos.y,
            startPos.z - playerPos.z
        );
        const cameraComponent = this.mainCamera.getComponent(Camera);
        const startFov = cameraComponent?.fov ?? 0;
        let targetFov = startFov;
        if (cameraComponent) {
            this._cameraFovBeforeMove = cameraComponent.fov;
            if (increaseFov) {
                targetFov = this._cameraFovBeforeMove + this.cameraFovIncrease;
            }
        }

        // 目标位置 = 目标点 + 相同的偏移
        const endPos = new Vec3(
            targetPos.x + cameraOffset.x,
            targetPos.y + cameraOffset.y,
            targetPos.z + cameraOffset.z
        );
        if (increaseFov) {
            endPos.y += this.cameraHeightIncrease;
        }

        let elapsed = 0;
        const duration = durationTime > 0 ? durationTime : this.cameraMoveTime;
        const delay = delayTime > 0 ? delayTime : this.cameraStayTime;

        const updateCamera = (dt: number) => {
            elapsed += dt;
            const t = Math.min(elapsed / duration, 1);
            const easeT = t * t * (3 - 2 * t); // smoothstep

            const currentPos = new Vec3();
            Vec3.lerp(currentPos, startPos, endPos, easeT);
            this.mainCamera.setWorldPosition(currentPos);

            if (cameraComponent) {
                cameraComponent.fov = startFov + (targetFov - startFov) * easeT;
            }

            if (t >= 1) {
                this.unschedule(updateCamera);
                onComplete1?.();
                // 延迟后镜头回到玩家
                this.scheduleOnce(() => {
                    this.returnCameraToPlayer(onComplete, duration);
                }, delay);
            }
        };

        this.schedule(updateCamera, 0);
    }

    /**
     * 镜头返回玩家
     */
    private returnCameraToPlayer(onComplete?: () => void, durationTime?: number) {
        if (!this.mainCamera || !this.playerNode) {
            onComplete?.();
            return;
        }

        const startPos = this.mainCamera.worldPosition.clone();
        const playerPos = this.playerNode.worldPosition;
        const cameraComponent = this.mainCamera.getComponent(Camera);
        const cameraFollow = this.mainCamera.getComponent(CameraFollow);
        const startFov = cameraComponent?.fov ?? 0;
        const targetFov = this._cameraFovBeforeMove;
        const targetOffset = cameraFollow?.offset ?? this._initialCameraOffset;

        // 使用初始摄像机偏移计算返回位置
        const endPos = new Vec3(
            playerPos.x + targetOffset.x,
            playerPos.y + targetOffset.y,
            playerPos.z + targetOffset.z
        );

        let elapsed = 0;
        const duration = durationTime;

        const updateCamera = (dt: number) => {
            elapsed += dt;
            const t = Math.min(elapsed / duration, 1);
            const easeT = t * t * (3 - 2 * t);

            const currentPos = new Vec3();
            Vec3.lerp(currentPos, startPos, endPos, easeT);
            this.mainCamera.setWorldPosition(currentPos);
            if (cameraComponent && targetFov !== null) {
                cameraComponent.fov = startFov + (targetFov - startFov) * easeT;
            }

            if (t >= 1) {
                this.unschedule(updateCamera);

                // 重新启用玩家控制
                const playerController = this.playerNode.getComponent('PlayerController');
                if (playerController) {
                    (playerController as any).enabled = true;
                }

                onComplete?.();

                if (cameraComponent && targetFov !== null) {
                    cameraComponent.fov = targetFov;
                }
                this._cameraFovBeforeMove = null;
                if (cameraFollow) {
                    cameraFollow.snapToTarget();
                    cameraFollow.enabled = true;
                }
            }
        };

        this.schedule(updateCamera, 0);
    }

    /**
     * 获取升级状态
     */
    public getUpgradeState(index: number): UpgradeState {
        if (index >= 0 && index < this._upgradeStates.length) {
            return this._upgradeStates[index];
        }
        return UpgradeState.Locked;
    }
}
