import { _decorator, Component, find, Mask, Node, Quat, RenderRoot2D, tween, UITransform, Vec3 } from 'cc';
import { StoragePoint } from './Resource/StoragePoint';
import { ResourceType } from './ResourceManager/ResourceType';
import { CameraFollow } from '../script/CameraFollow';
import { VirtualJoystick } from '../script/VirtualJoystick';
import { ResourceComsumer } from './Resource/ResourceComsumer';
import { UpgradeManager } from '../script/UpgradeManager';
import { AnalyticsManager } from './AnalyticsManager';
const { ccclass, property } = _decorator;

@ccclass('ArrowTipController')
export class ArrowTipController extends Component {
    public static inst: ArrowTipController;  // 单例实例
    
    // 新增：目标位置箭头节点（需在编辑器绑定）
    @property({ type: Node, tooltip: '目标位置的箭头提示节点' })
    targetArrowTip: Node = null!;

    // 箭头相关属性（需在编辑器中绑定）
    // @property({ type: Node, tooltip: '状态指向箭头提示节点' })
    arrowTip: Node = null!;
    @property({ type: Vec3, tooltip: '箭头相对于玩家的偏移量' })
    arrowOffset: Vec3 = new Vec3(0, 0, 0);

    // 当前箭头指向的目标节点（用于触发判断）
    private currentTargetNode: Node | null = null;

    private _tmpVec3: Vec3 = new Vec3(0,0,0);

    @property({ type: CameraFollow, tooltip: '相机跟随组件' })
    public cameraFollow: CameraFollow = null!;

    @property({ type: VirtualJoystick, tooltip: '虚拟摇杆组件' })
    public virtualStick: VirtualJoystick = null!;

    @property({ type: StoragePoint, tooltip: '玩家资源' })
    public playerResource: StoragePoint = null!;
    @property({ type: StoragePoint, tooltip: '玩家金币' })
    public playerCoin: StoragePoint = null!;

    @property({ type: Node, tooltip: '资源1的箭头提示节点' })
    public guideNode1: Node = null!;
    @property({ type: Node, tooltip: '资源2的箭头提示节点' })
    public guideNode2: Node = null!;
    @property({ type: Node, tooltip: '资源3的箭头提示节点' })
    public guideNode3: Node = null!;
    @property({ type: Node, tooltip: '资源4的箭头提示节点' })
    public guideNode4: Node = null!;
    @property({ type: Node, tooltip: '资源5的箭头提示节点' })
    public guideNode5: Node = null!;
    @property({ type: Node, tooltip: '资源6的箭头提示节点' })
    public guideNode6: Node = null!;
    @property({ type: Node, tooltip: '资源7的箭头提示节点' })
    public guideNode7: Node = null!;

    @property({ type: Node, tooltip: '解锁1的箭头提示节点' })
    public unlockNode1: Node = null!;
    @property({ type: Node, tooltip: '解锁2的箭头提示节点' })
    public unlockNode2: Node = null!;
    @property({ type: Node, tooltip: '解锁3的箭头提示节点' })
    public unlockNode3: Node = null!;
    @property({ type: Node, tooltip: '解锁4的箭头提示节点' })
    public unlockNode4: Node = null!;
    @property({ type: Node, tooltip: '解锁5的箭头提示节点' })
    public unlockNode5: Node = null!;

    @property({ type: StoragePoint, tooltip: '资源1的存储点' })
    public storage1: StoragePoint = null!;
    @property({ type: StoragePoint, tooltip: '资源2的存储点' })
    public storage2: StoragePoint = null!;
    @property({ type: StoragePoint, tooltip: '资源3的存储点' })
    public storage3: StoragePoint = null!;
    @property({ type: StoragePoint, tooltip: '资源4的存储点' })
    public storage4: StoragePoint = null!;
    @property({ type: StoragePoint, tooltip: '资源5的存储点' })
    public storage5: StoragePoint = null!;

    @property({ type: UITransform, tooltip: 'UI转换组件' })
    public uiTransform: UITransform = null!;
    @property({ tooltip: '箭头整体滚动速度' })
    public arrowScrollSpeed: number = 54;

    private firstDropMoney: boolean = true;
    private index: number = 0;

    private eventSended: boolean = false;
    private eventSended2: boolean = false;
    private _flowContainer: Node | null = null;
    private _flowContainerTransform: UITransform | null = null;
    private _flowOffset: number = 0;
    private readonly _flowTileHeight: number = 54;

    protected onLoad() {
        // 单例初始化
        if (ArrowTipController.inst) {
            console.error("ArrowTipController实例已存在");
            this.destroy();
            return;
        }
        
        ArrowTipController.inst = this;
        this.arrowTip = this.node;  // 自动获取自身节点
        this.arrowTip.active = false;  // 默认隐藏

        // 新增：初始化目标箭头为隐藏
        this.targetArrowTip.active = false;
        this.initializeArrowFlow();
    }

    // 更新箭头状态（由PlayerController调用）
    updateArrowTip(playerNode: Node) {

        //const currentState = GameFlowManager.inst.currentState;
        let targetNode: Node | null = null;

        this._tmpVec3.y = 0;

        targetNode = this.guideNode1;

        const resourceType = this.playerResource.resourceType2[0];

        if(resourceType != ResourceType.NONE){
            if(resourceType  == ResourceType.RESOURCE1)
            {
                targetNode = this.guideNode2;
                if(this.index == 0){
                    this.index = 1;
                    tween(this.cameraFollow.offset)
                        .to(0.8, { z: 96 })
                        .start();
                    AnalyticsManager.instance.onLevelStart();
                    // this.moveCameraTo(targetNode, null, 0.8);
                }
            }
            else if(resourceType  == ResourceType.RESOURCE2)
            {
                targetNode = this.guideNode4;
                if(this.index == 2){
                    this.index = 3;
                    // this.moveCameraTo(targetNode, null, 0.6);
                }
            }
            else if(resourceType  == ResourceType.RESOURCE3)
            {
                targetNode = this.guideNode6;
                if(!this.eventSended)
                {
                    // AnalyticsManager.trackEvent(AnalyticsEvent.CHALLENGE_PASS_25);
                    this.eventSended = true;
                }
            }
        }
        else{
            if(this.storage1.hasResource || (this.index == 1 || this.index == 2)){
                targetNode = this.storage1.node;
                if(this.index == 1){
                    this.index = 2;
                    // this.moveCameraTo(targetNode);
                }
            }

            // if(this.storage2.hasResource){
            //     targetNode = this.storage2.node;
            // }

            if(this.storage3.hasResource && this.storage3.amount >= 5){
                targetNode = this.storage3.node;
            }

            if(this.storage4.hasResource){
                targetNode = this.storage4.node;
            }

            // if(this.storage5.hasResource){
            //     targetNode = this.guideNode7;
            // }
        }

        if(this.storage5.hasResource){
            targetNode = this.storage5.node;
            if(this.firstDropMoney){
                this.firstDropMoney = false;
                const unlockZone1 = find("Tiles/TileUnlockConveyor1");
                unlockZone1.scale.set(0.001, 0.001, 0.001);
                unlockZone1.active = true;
                tween(unlockZone1)
                .to(0.3, { scale: new Vec3(1, 1, 1) })
                .start();
            }
        }

        // if(!this.unlockNode1 || !this.unlockNode1.isValid)
        //     targetNode = null;

        // if(this.unlockNode2 && this.unlockNode2.isValid && this.unlockNode2.active == false && (!this.unlockNode1 || !this.unlockNode1.isValid || this.unlockNode1.getComponent(ResourceComsumer)._compeleted))
        //     targetNode = null;
        // else if(this.unlockNode3 && this.unlockNode3.isValid && this.unlockNode3.active == false && (!this.unlockNode2 || !this.unlockNode2.isValid || this.unlockNode2.getComponent(ResourceComsumer)._compeleted))
        //     targetNode = null;

        if(this.playerCoin.hasResource){
            if(this.unlockNode1 && this.unlockNode1.active){
                targetNode = this.unlockNode1;
            }
            else if(this.unlockNode2 && this.unlockNode2.active){
                targetNode = this.unlockNode2;
            }
            else if(this.unlockNode3 && this.unlockNode3.active){
                targetNode = this.unlockNode3;
            }
            else if(this.unlockNode4 && this.unlockNode4.active)
                targetNode = this.unlockNode4;
            else if(this.unlockNode5 && this.unlockNode5.active)
                targetNode = this.unlockNode5;

            if(!this.eventSended2)
            {
                // AnalyticsManager.trackEvent(AnalyticsEvent.CHALLENGE_PASS_50);
                this.eventSended2 = true;
            }
        }

        this.currentTargetNode = targetNode;  // 同步目标节点

        if (!targetNode || !targetNode.active) {
            this.operateArrowTip(false);
            return;
        }

        this.targetArrowTip.setWorldPosition(targetNode.worldPosition.clone().add(this._tmpVec3));

        // 更新箭头位置和旋转
        
        const playerPos = playerNode.worldPosition;
        this.arrowTip.setWorldPosition(
            playerPos.x + this.arrowOffset.x,
            playerPos.y + this.arrowOffset.y,
            playerPos.z + this.arrowOffset.z
        );

        const distance = Vec3.distance(this.arrowTip.worldPosition, this.targetArrowTip.worldPosition);
        if(distance < 2){
            this.operateArrowTip(false);
            return;
        }

        const v1 = Math.floor((distance - 1) / 3 * 100);
        const v2 = v1 % 54;
        const height = v1 - v2;
        this.updateArrowBodySize(height);

        this.operateArrowTip(true);

        const direction = new Vec3();
        Vec3.subtract(direction, targetNode.worldPosition, this.arrowTip.worldPosition);
        direction.normalize();
        const rotation = new Quat();
        Quat.fromViewUp(rotation, direction, Vec3.UP);
        Quat.rotateY(rotation, rotation, Math.PI);  // 180度偏移
        
        rotation.x = 0;
        rotation.z = 0;

        this.arrowTip.setRotation(rotation);
    }

    // 触发进入时判断是否隐藏箭头（由PlayerController调用）
    checkTriggerHide(triggerNode: Node) {
        console.log("checkTriggerHide", triggerNode.name, "parent:", triggerNode.parent.name, " TargetNode:", this.currentTargetNode.name);
        if (triggerNode.parent === this.currentTargetNode) {
            this.arrowTip.active = false;
        }
    }
    // 新增：重置手动隐藏状态（例如在触发离开时调用）
    resetManualHide() {
        console.log("checkTriggerHide resetManualHide");
    }

    private operateArrowTip(operate: boolean){
        this.arrowTip.active = operate;
        this.targetArrowTip.active = operate;
    }

    protected update(dt: number): void {
        this.updateArrowScroll(dt);
    }

    private initializeArrowFlow(): void {
        if (this._flowContainer || !this.uiTransform) {
            return;
        }

        const arrowBodyNode = this.uiTransform.node;
        const parentNode = arrowBodyNode.parent;
        if (!parentNode) {
            return;
        }

        const container = new Node(`${arrowBodyNode.name}_FlowMask`);
        container.layer = arrowBodyNode.layer;
        parentNode.addChild(container);
        container.setSiblingIndex(arrowBodyNode.getSiblingIndex());
        container.setPosition(arrowBodyNode.position);
        container.setRotation(arrowBodyNode.rotation);
        container.setScale(arrowBodyNode.scale);

        const containerTransform = container.addComponent(UITransform);
        containerTransform.setContentSize(this.uiTransform.width, this.uiTransform.height);
        containerTransform.setAnchorPoint(this.uiTransform.anchorPoint.x, this.uiTransform.anchorPoint.y);

        const mask = container.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;
        container.addComponent(RenderRoot2D);

        const bodyRenderRoot = arrowBodyNode.getComponent(RenderRoot2D);
        if (bodyRenderRoot) {
            bodyRenderRoot.enabled = false;
        }

        arrowBodyNode.setParent(container);
        arrowBodyNode.setPosition(0, 0, 0);
        arrowBodyNode.setRotationFromEuler(0, 0, 0);
        arrowBodyNode.setScale(1, 1, 1);

        this._flowContainer = container;
        this._flowContainerTransform = containerTransform;
        this.updateArrowBodySize(this.uiTransform.height);
    }

    private updateArrowBodySize(height: number): void {
        const visibleHeight = Math.max(0, height);
        const bodyHeight = visibleHeight + this._flowTileHeight;

        this.uiTransform.height = bodyHeight;
        if (this._flowContainerTransform) {
            this._flowContainerTransform.width = this.uiTransform.width;
            this._flowContainerTransform.height = visibleHeight;
        }
    }

    private updateArrowScroll(dt: number): void {
        if (!this.arrowTip.active || !this._flowContainer) {
            return;
        }

        this._flowOffset += dt * this.arrowScrollSpeed;
        if (this._flowOffset >= this._flowTileHeight) {
            this._flowOffset %= this._flowTileHeight;
        }

        this.uiTransform.node.setPosition(0, this._flowOffset, 0);
    }

        /**
         * 移动相机到目标节点
         * @param targetNode 目标节点
         * @param onComplete 完成回调
         */
        private moveCameraTo(targetNode: Node, onComplete?: () => void, delayTime?: number, increaseFov: boolean = false): void {

            // if (!targetNode || !this.cameraFollow) {
            //     console.warn('[GuideManager] 目标节点或相机跟随组件未设置');
            //     onComplete?.();
            //     return;
            // }

            if(delayTime > 0){
                this.scheduleOnce(() => {
                    UpgradeManager.instance.moveCameraToTarget(targetNode, 0.8, 0.5, onComplete, undefined, increaseFov);
                }, delayTime);
                return;
            }
            else {
                UpgradeManager.instance.moveCameraToTarget(targetNode, 0.8, 0.5, onComplete, undefined, increaseFov);
            }

            // this.virtualStick.close = true;
            // this.cameraFollow.followTempTarget(targetNode, 0.2, 3, () => {
            //     this.virtualStick.close = false;
            //     onComplete?.();
            // });
            // return;
        }
}
