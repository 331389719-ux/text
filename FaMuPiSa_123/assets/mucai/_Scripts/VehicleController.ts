
import { _decorator, Component, Node, Vec3, IVec3 } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('VehicleController')
export class VehicleController extends Component {

    // 由调度器在运行时进行设置
    public id: number = 0;
    public moveSpeed: number = 5;
    public scheduler: any = null;
    
    // 车辆内部状态
    public isInQueue: boolean = true;
    public isDetached: boolean = false;
    public isLoading: boolean = false;

    // 路径信息
    public finalDestination: Vec3 | null = null;

    update(deltaTime: number) {
        // 此更新循环仅在车辆脱离主队列后生效
        if (this.isDetached && this.finalDestination) {
            // 脱离队列，单独直线移动到最终目的地C点
            this._moveTowards(this.finalDestination, deltaTime, true);
        }
    }

    /**
     * 移动到指定位置
     * @param targetPosition 目标世界坐标
     * @param deltaTime 帧时间
     * @param isFinalDestination 是否是最终点C，到达后需要通知调度器
     */
    private _moveTowards(targetPosition: IVec3, deltaTime: number, isFinalDestination: boolean) {
        const currentPosition = this.node.worldPosition;
        const direction = Vec3.subtract(new Vec3(), targetPosition, currentPosition).normalize();
        
        // 简单的位移
        const displacement = direction.multiplyScalar(this.moveSpeed * deltaTime);
        this.node.setWorldPosition(currentPosition.add(displacement));

        // 使车辆朝向目标
        this.node.lookAt(targetPosition);

        // 检查是否到达目的地
        if (Vec3.distance(this.node.worldPosition, targetPosition) < 0.5) {
            if (isFinalDestination && this.scheduler) {
                this.scheduler.onVehicleArrivedAtC(this);
            }
        }
    }
}
