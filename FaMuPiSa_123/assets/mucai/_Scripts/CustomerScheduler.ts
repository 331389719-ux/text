import { _decorator, Animation, Component, instantiate, Node, Tween, tween, Vec3, find } from 'cc';
import { AnalyticsManager } from './AnalyticsManager';
import { SuperHTML } from './SuperHTML';


const { ccclass, property } = _decorator;

enum CustomerMoveState {
    Forward = 0,
    ToSeat = 1,
    Seated = 2,
}

interface CustomerRuntimeData {
    node: Node;
    state: CustomerMoveState;
    seatNode: Node | null;
    endPanelTriggerZ: number;
}

@ccclass('CustomerScheduler')
export class CustomerScheduler extends Component {

    @property({ type: [Node], tooltip: '可用于随机生成的顾客模板节点' })
    public customerTemplates: Node[] = [];

    @property({ type: [Node], tooltip: '4个出生范围点' })
    public spawnAreaPoints: Node[] = [];

    @property({ type: Node, tooltip: '顾客直走阶段的目标点，只使用它的 z 值' })
    public targetPoint: Node = null;

    @property({ type: [Node], tooltip: '8个顾客停靠位置' })
    public seatPoints: Node[] = [];

    @property({ tooltip: '生成间隔(秒)' })
    public spawnInterval: number = 0.5;

    @property({ tooltip: '场上最大顾客数量' })
    public maxCustomerCount: number = 8;

    @property({ tooltip: '直走阶段速度' })
    public forwardMoveSpeed: number = 3;

    @property({ tooltip: '前往停靠位速度' })
    public seatMoveSpeed: number = 3;

    @property({ tooltip: '到达判定距离' })
    public arriveDistance: number = 0.15;

    @property({ tooltip: '前往停靠位时额外增加的 z 偏移' })
    public seatApproachZOffset: number = 1;

    @property({ tooltip: '顾客最终坐下时的 y 值' })
    public seatedY: number = 0.668;

    @property({ tooltip: '开始时隐藏模板节点' })
    public hideTemplatesOnStart: boolean = true;

    @property({ tooltip: 'FillTip q弹出现时长' })
    public fillTipPopDuration: number = 0.2;

    @property({ tooltip: 'FillTip q弹超出缩放' })
    public fillTipPopOvershootScale: number = 1.12;

    private _spawnTimer = 0;
    private _customers: CustomerRuntimeData[] = [];
    private _occupiedSeats: Set<Node> = new Set();
    private _tempMoveDir: Vec3 = new Vec3();
    private _tempCurrentPos: Vec3 = new Vec3();
    private _tempTargetPos: Vec3 = new Vec3();
    private _flatLookAtPos: Vec3 = new Vec3();
    private _hasShownEndPanel = false;

    protected start(): void {
        if (this.hideTemplatesOnStart) {
            for (const template of this.customerTemplates) {
                if (template) {
                    template.active = false;
                }
            }
        }
    }

    protected update(deltaTime: number): void {
        this.updateSpawner(deltaTime);
        this.updateCustomers(deltaTime);
    }

    private updateSpawner(deltaTime: number): void {
        if (!this.canSpawnCustomers()) {
            return;
        }

        this._spawnTimer += deltaTime;
        if (this._spawnTimer < this.spawnInterval) {
            return;
        }

        this._spawnTimer = 0;
        this.spawnCustomer();
    }

    private updateCustomers(deltaTime: number): void {
        for (const customer of this._customers) {
            if (!customer.node || !customer.node.isValid) {
                continue;
            }

            switch (customer.state) {
                case CustomerMoveState.Forward:
                    this.updateForwardMove(customer, deltaTime);
                    break;
                case CustomerMoveState.ToSeat:
                    this.updateMoveToSeat(customer, deltaTime);
                    break;
                case CustomerMoveState.Seated:
                    break;
            }
        }
    }

    private canSpawnCustomers(): boolean {
        return this.customerTemplates.length > 0
            && this.spawnAreaPoints.length >= 4
            && !!this.targetPoint
            && this.getActiveCustomerCount() < this.maxCustomerCount
            && this.getAvailableSeatCount() > 0;
    }

    private spawnCustomer(): void {
        const template = this.getRandomTemplate();
        if (!template) {
            return;
        }

        const customer = instantiate(template);
        const spawnPosition = this.getRandomSpawnPosition();
        customer.active = true;
        customer.setParent(this.node);
        customer.setWorldPosition(spawnPosition);
        this.lookTowardsPositiveZ(customer);
        this.playAnimationByIndex(customer, 0);
        this.resetCustomerFillTip(customer);

        this._customers.push({
            node: customer,
            state: CustomerMoveState.Forward,
            seatNode: null,
            endPanelTriggerZ: this.getForwardHalfwayZ(spawnPosition.z),
        });
    }

    private updateForwardMove(customer: CustomerRuntimeData, deltaTime: number): void {
        const currentPos = customer.node.worldPosition;
        const nextPos = new Vec3(
            currentPos.x,
            currentPos.y,
            currentPos.z + this.forwardMoveSpeed * deltaTime
        );

        customer.node.setWorldPosition(nextPos);
        this.lookTowardsPositiveZ(customer.node);
        if (nextPos.z >= customer.endPanelTriggerZ) {
            this.showEndPanelOnce();
        }

        if (nextPos.z <= this.targetPoint.worldPosition.z) {
            return;
        }

        const seatNode = this.reserveRandomSeat();
        if (!seatNode) {
            return;
        }

        customer.seatNode = seatNode;
        customer.state = CustomerMoveState.ToSeat;
    }

    private updateMoveToSeat(customer: CustomerRuntimeData, deltaTime: number): void {
        if (!customer.seatNode || !customer.seatNode.isValid) {
            customer.state = CustomerMoveState.Seated;
            return;
        }

        customer.node.getWorldPosition(this._tempCurrentPos);
        customer.seatNode.getWorldPosition(this._tempTargetPos);
        const approachZ = this._tempTargetPos.z + this.seatApproachZOffset;
        const deltaZ = approachZ - this._tempCurrentPos.z;
        const deltaX = this._tempTargetPos.x - this._tempCurrentPos.x;
        const moveStep = this.seatMoveSpeed * deltaTime;

        if (Math.abs(deltaZ) > this.arriveDistance) {
            const nextZ = this._tempCurrentPos.z + Math.sign(deltaZ) * Math.min(Math.abs(deltaZ), moveStep);
            const stageTarget = new Vec3(this._tempCurrentPos.x, this._tempCurrentPos.y, approachZ);
            customer.node.setWorldPosition(this._tempCurrentPos.x, this._tempCurrentPos.y, nextZ);
            this.lookAtWorldPosition(customer.node, stageTarget);
            return;
        }

        customer.node.setWorldPosition(this._tempCurrentPos.x, this._tempCurrentPos.y, approachZ);

        if (Math.abs(deltaX) > this.arriveDistance) {
            const nextX = this._tempCurrentPos.x + Math.sign(deltaX) * Math.min(Math.abs(deltaX), moveStep);
            const stageTarget = new Vec3(this._tempTargetPos.x, this._tempCurrentPos.y, approachZ);
            customer.node.setWorldPosition(nextX, this._tempCurrentPos.y, approachZ);
            this.lookAtWorldPosition(customer.node, stageTarget);
            return;
        }

        customer.node.setWorldPosition(this._tempTargetPos.x, this.seatedY, approachZ);
        customer.node.setRotationFromEuler(0, 0, 0);
        customer.state = CustomerMoveState.Seated;
        this.playAnimationByIndex(customer.node, 1);
        this.playCustomerFillTipPop(customer.node);
    }

    private getRandomTemplate(): Node | null {
        const validTemplates = this.customerTemplates.filter((node) => !!node);
        if (validTemplates.length === 0) {
            return null;
        }

        const index = Math.floor(Math.random() * validTemplates.length);
        return validTemplates[index];
    }

    private getRandomSpawnPosition(): Vec3 {
        const points = this.spawnAreaPoints
            .slice(0, 4)
            .filter((node) => !!node)
            .map((node) => node.worldPosition.clone());

        if (points.length < 4) {
            return this.node.worldPosition.clone();
        }

        const minX = Math.min(...points.map((point) => point.x));
        const maxX = Math.max(...points.map((point) => point.x));
        const minZ = Math.min(...points.map((point) => point.z));
        const maxZ = Math.max(...points.map((point) => point.z));
        const averageY = points.reduce((sum, point) => sum + point.y, 0) / points.length;

        return new Vec3(
            this.randomRange(minX, maxX),
            averageY,
            this.randomRange(minZ, maxZ)
        );
    }

    private getAvailableSeatCount(): number {
        return this.seatPoints.filter((seat) => !!seat && !this._occupiedSeats.has(seat)).length;
    }

    private getActiveCustomerCount(): number {
        this._customers = this._customers.filter((customer) => !!customer.node && customer.node.isValid);
        return this._customers.length;
    }

    private reserveRandomSeat(): Node | null {
        const availableSeats = this.seatPoints.filter((seat) => !!seat && !this._occupiedSeats.has(seat));
        if (availableSeats.length === 0) {
            return null;
        }

        const index = Math.floor(Math.random() * availableSeats.length);
        const seatNode = availableSeats[index];
        this._occupiedSeats.add(seatNode);
        return seatNode;
    }

    private playAnimationByIndex(customerNode: Node, clipIndex: number): void {
        const animationNode = customerNode.children[0] ?? customerNode;
        const animation = animationNode.getComponent(Animation) ?? animationNode.getComponentInChildren(Animation);
        if (!animation || animation.clips.length <= clipIndex) {
            return;
        }

        animation.play(animation.clips[clipIndex].name);
    }

    private resetCustomerFillTip(customerNode: Node): void {
        const fillTipNode = this.getCustomerFillTip(customerNode);
        if (!fillTipNode) {
            return;
        }

        Tween.stopAllByTarget(fillTipNode);
        fillTipNode.active = false;
        fillTipNode.setScale(0, 0, 0);
    }

    private playCustomerFillTipPop(customerNode: Node): void {
        const fillTipNode = this.getCustomerFillTip(customerNode);
        if (!fillTipNode) {
            return;
        }

        Tween.stopAllByTarget(fillTipNode);
        fillTipNode.active = true;
        fillTipNode.setScale(0, 0, 0);

        const overshootScale = new Vec3(
            this.fillTipPopOvershootScale,
            this.fillTipPopOvershootScale,
            this.fillTipPopOvershootScale
        );

        tween(fillTipNode)
            .to(this.fillTipPopDuration, { scale: overshootScale }, { easing: 'backOut' })
            .to(0.08, { scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
            .start();
    }

    private getForwardHalfwayZ(startZ: number): number {
        if (!this.targetPoint) {
            return startZ;
        }

        return startZ + (this.targetPoint.worldPosition.z - startZ) * 0.5;
    }

    private showEndPanelOnce(): void {
        if (this._hasShownEndPanel) {
            return;
        }

        this._hasShownEndPanel = true;
        this.scheduleOnce(() => {
            const endPanel = find("Canvas/EndPanel");
            if (endPanel) {
                endPanel.active = true;
            }
            // find("Canvas/JoystickContainer").getComponent(VirtualJoystick).close = true;
            AnalyticsManager.instance.onCompleted();
            AnalyticsManager.instance.onShowEndCard();
            AnalyticsManager.instance.onInstall();

            SuperHTML.game_end();
            SuperHTML.download();
        }, 1);
    }

    private getCustomerFillTip(customerNode: Node): Node | null {
        return customerNode.getChildByName('FillTip');
    }

    private lookTowardsPositiveZ(customerNode: Node): void {
        customerNode.getWorldPosition(this._flatLookAtPos);
        this._flatLookAtPos.z += 1;
        customerNode.lookAt(this._flatLookAtPos);
        const euler = customerNode.eulerAngles.clone();
        customerNode.setRotationFromEuler(euler.x, euler.y + 180, euler.z);
    }

    private lookAtWorldPosition(customerNode: Node, targetPos: Vec3): void {
        customerNode.getWorldPosition(this._flatLookAtPos);
        this._flatLookAtPos.set(targetPos.x, this._flatLookAtPos.y, targetPos.z);
        customerNode.lookAt(this._flatLookAtPos);
        const euler = customerNode.eulerAngles.clone();
        customerNode.setRotationFromEuler(euler.x, euler.y + 180, euler.z);
    }

    private randomRange(min: number, max: number): number {
        return min + Math.random() * (max - min);
    }
}
