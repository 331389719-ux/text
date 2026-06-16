import { _decorator, Component, Node, Vec2, Vec3, UITransform, Input, EventTouch } from 'cc';
const { ccclass, property } = _decorator;

/**
 * 虚拟摇杆控制器（参考JoystickController实现）
 * 提供触摸屏设备的移动控制
 */
@ccclass('VirtualJoystick')
export class VirtualJoystick extends Component {
    
    @property({ type: Node, tooltip: "摇杆背景节点" })
    public joystickBg: Node = null;
    
    @property({ type: Node, tooltip: "摇杆把手节点" })
    public joystickHandle: Node = null;
    
    @property({ tooltip: "摇杆半径" })
    public joystickRadius: number = 80;
    
    @property({ tooltip: "是否在屏幕任意位置创建摇杆" })
    public createOnTouch: boolean = true;
    
    @property({ tooltip: "死区半径(0-1)" })
    public deadZone: number = 0.1;
    
    @property({ tooltip: "是否根据把手位置调整速度（开启后离中心越远速度越快）" })
    public variableSpeed: boolean = true;

    public close: boolean = false;
    
    // 私有属性
    private _isDragging: boolean = false;
    private _joystickCenter: Vec2 = new Vec2();
    private _currentDirection: Vec2 = new Vec2();
    private _bgUITransform: UITransform = null;
    private _handleUITransform: UITransform = null;
    private _isVisible: boolean = false;
    private _canvasNode: Node = null;

    // 输入值
    private _horizontalInput: number = 0;
    private _verticalInput: number = 0;

    public get horizontalInput(): number { return this._horizontalInput; }
    public get verticalInput(): number { return this._verticalInput; }
    public get isTouching(): boolean { return this._isDragging; }

    protected onLoad(): void {
        this.initializeComponents();
        this.setupEventListeners();
        this.hideJoystick();
    }

    protected onDestroy(): void {
        this.removeEventListeners();
    }

    /**
     * 初始化组件
     */
    private initializeComponents(): void {
        // 找到Canvas节点用于全局事件监听
        this._canvasNode = this.findCanvasNode();
        
        if (this.joystickBg && this.joystickHandle) {
            this._bgUITransform = this.joystickBg.getComponent(UITransform);
            this._handleUITransform = this.joystickHandle.getComponent(UITransform);
        }
    }

    /**
     * 查找Canvas节点
     */
    private findCanvasNode(): Node {
        let current = this.node;
        while (current.parent) {
            current = current.parent;
            if (current.name === 'Canvas' || current.getComponent('cc.Canvas')) {
                return current;
            }
        }
        return current;
    }

    /**
     * 设置事件监听
     */
    private setupEventListeners(): void {
        if (this._canvasNode) {
            this._canvasNode.on(Input.EventType.TOUCH_START, this.onTouchStart, this);
            this._canvasNode.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
            this._canvasNode.on(Input.EventType.TOUCH_END, this.onTouchEnd, this);
            this._canvasNode.on(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        }
    }

    /**
     * 移除事件监听
     */
    private removeEventListeners(): void {
        if (this._canvasNode) {
            this._canvasNode.off(Input.EventType.TOUCH_START, this.onTouchStart, this);
            this._canvasNode.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
            this._canvasNode.off(Input.EventType.TOUCH_END, this.onTouchEnd, this);
            this._canvasNode.off(Input.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        }
    }

    /**
     * 触摸开始
     */
    private onTouchStart(event: EventTouch): void {
        if (this.close) return;
        const touchPos = event.getUILocation();
        
        // 如果摇杆不可见且启用了动态创建
        if (this.createOnTouch && !this._isVisible) {
            this.showJoystickAt(touchPos);
            this._isDragging = true;
            this.updateJoystick(touchPos);
        }
        // 如果摇杆可见，检查触摸是否在摇杆范围内
        else if (this._isVisible && this.isTouchInJoystick(touchPos)) {
            this._isDragging = true;
            this.updateJoystick(touchPos);
        }
    }

    /**
     * 触摸移动
     */
    private onTouchMove(event: EventTouch): void {
        if (this.close) return;
        if (this._isDragging) {
            this.updateJoystick(event.getUILocation());
        }
    }

    /**
     * 触摸结束
     */
    private onTouchEnd(event: EventTouch): void {

        if (this._isDragging) {
            this._isDragging = false;
            this.resetJoystick();
            
            if (this.createOnTouch) {
                this.hideJoystick();
            }
        }
    }

    /**
     * 检查触摸点是否在摇杆范围内
     */
    private isTouchInJoystick(touchPos: Vec2): boolean {
        if (!this._isVisible || !this.joystickBg) {
            return false;
        }
        
        // 转换触摸位置到摇杆背景的本地坐标
        const localPos = new Vec3();
        this._bgUITransform.convertToNodeSpaceAR(new Vec3(touchPos.x, touchPos.y, 0), localPos);
        
        // 检查是否在摇杆半径范围内
        return localPos.length() <= this.joystickRadius;
    }

    /**
     * 更新摇杆状态
     */
    private updateJoystick(touchPos: Vec2): void {
        if (this.close) return;
        if (!this._isVisible || !this.joystickBg) {
            return;
        }
        
        // 转换触摸位置到摇杆本地坐标
        const localPos = new Vec3();
        this._bgUITransform.convertToNodeSpaceAR(new Vec3(touchPos.x, touchPos.y, 0), localPos);
        
        // 计算距离和方向
        const distance = Math.sqrt(localPos.x * localPos.x + localPos.y * localPos.y);
        const normalizedDistance = Math.min(distance / this.joystickRadius, 1.0);
        
        if (normalizedDistance > this.deadZone) {
            // 计算方向向量
            this._currentDirection.set(localPos.x, localPos.y).normalize();
            
            // 限制把手位置在摇杆范围内
            const clampedDistance = Math.min(distance, this.joystickRadius);
            const handlePos = Vec2.multiplyScalar(new Vec2(), this._currentDirection, clampedDistance);
            this.joystickHandle.setPosition(handlePos.x, handlePos.y, 0);
            
            // 计算输出方向
            // 如果启用可变速度，根据把手位置调整intensity；否则始终为1
            let intensity = 1.0;
            if (this.variableSpeed) {
                intensity = (normalizedDistance - this.deadZone) / (1.0 - this.deadZone);
            }
            
            // 水平输入（X轴）
            this._horizontalInput = this._currentDirection.x * intensity;
            // 垂直输入（Y轴取反映射到Z轴）
            this._verticalInput = -this._currentDirection.y * intensity;
            
        } else {
            // 在死区内，无输出
            this._horizontalInput = 0;
            this._verticalInput = 0;
            this.joystickHandle.setPosition(0, 0, 0);
        }
    }

    /**
     * 重置摇杆
     */
    private resetJoystick(): void {
        this._currentDirection.set(0, 0);
        this._horizontalInput = 0;
        this._verticalInput = 0;
        
        // 回到中心
        if (this.joystickHandle) {
            this.joystickHandle.setPosition(0, 0, 0);
        }
    }

    /**
     * 在指定位置显示摇杆
     */
    private showJoystickAt(position: Vec2): void {
        this._joystickCenter.set(position);
        
        // 转换UI坐标到父节点的本地坐标
        const parentTransform = this.node.parent?.getComponent(UITransform);
        if (parentTransform) {
            const localPos = new Vec3();
            parentTransform.convertToNodeSpaceAR(new Vec3(position.x, position.y, 0), localPos);
            this.node.setPosition(localPos);
        } else {
            this.node.setPosition(position.x, position.y, 0);
        }
        
        this.showJoystick();
    }

    /**
     * 显示摇杆
     */
    private showJoystick(): void {
        this._isVisible = true;
        this.node.active = true;
    }

    /**
     * 隐藏摇杆
     */
    private hideJoystick(): void {
        this._isVisible = false;
        if (this.createOnTouch) {
            this.node.active = false;
        }
        this.resetJoystick();
    }

    /**
     * 重置摇杆（公共方法）
     */
    public reset(): void {
        this._isDragging = false;
        this.resetJoystick();
        this.hideJoystick();
    }
}
