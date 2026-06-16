import { _decorator, Collider, Component, ITriggerEvent, SkeletalAnimation, tween, Vec3, Node, animation } from "cc";
import { StoragePoint } from "./Resource/StoragePoint";
import { ResourceManager } from "./Resource/ResourceManager";
import { AnalyticsManager } from "./AnalyticsManager";

const { ccclass, property } = _decorator;

export enum SellerState{
    Move,
    Collecting,
    Selling
}

@ccclass('SellerController')
export class SellerController extends Component {

    @property({ type: StoragePoint})
    public selfStoragePoint: StoragePoint = null!;

    @property({ type: StoragePoint, tooltip: "目标存储" })
    public targetStorage: StoragePoint = null!;

    @property({ type: StoragePoint})
    public woodStoragePoint: StoragePoint = null!;

    @property({ tooltip: "移动速度" })
    public moveSpeed: number = 10;

    @property({ tooltip: "收集间隔" })
    public collectInterval: number = 0.3;
    @property
    public dropInterval: number = 0.2;

    @property({ type: SkeletalAnimation, tooltip: "骨骼动画" })
    public skeletalAnimation: SkeletalAnimation = null!;

    @property({ tooltip: "闲置动画" })
    public idleAnimation: string = "idle1";

    @property({ tooltip: "收集动画" })
    public collectAnimation: string = "collect1";

    @property({ tooltip: "移动动画" })
    public moveAnimation: string = "move1";
    
    @property({type: Node})
    public sellingPos: Node = null!;

    @property({type: Node})
    public collectPos: Node = null!

    @property
    public sellAngle: number = -180;

    @property({type: Node})
    public sellerTargetPos: Node = null!;

    public state: SellerState = SellerState.Move;

    private _currentAnimation: string = this.idleAnimation;

    private _intervalId: number = -1;

    private timer: number = 0;

    private _waiting: boolean = true;

    protected update(dt: number): void {

        switch(this.state){
            case SellerState.Collecting:
                if(this.targetStorage.amount > 0){
                    this.state = SellerState.Selling;
                    this.skeletalAnimation.play("Work_Idle_KaoRou");
                }
                // this.collectUpdate(dt);
                break;
            case SellerState.Selling:
                if(this.targetStorage.amount == 0)
                {
                    this.state = SellerState.Collecting;
                    this.skeletalAnimation.play("Idle");
                }

                // this.sellUpdate(dt);
                break;
        }
    }

    async start() {
        // this.scheduleOnce(async () => {
        //     if(this.targetStorage.amount <= 0 && this.woodStoragePoint.amount > 0){
        //         this.moveToCollectPoint();
        //     }
        //     else{
        //         this.moveToSellPoint();
        //     }
        // }, 1);

        tween(this.node)
        .call(() => {
            this.skeletalAnimation.play("Run");
            console.log("Seller Play walk Animation!");
        })
        .to(1, { worldPosition: this.sellerTargetPos.worldPosition })
        .call(() =>{
            this.skeletalAnimation.play("Work_Idle_KaoRou");
            this.state = SellerState.Selling;
        })
        .start();

        AnalyticsManager.instance.onLevelProgress75();
    }

    private moveToSellPoint(){
        tween(this.node)
        .call(() => {
            this.node.lookAt(this.sellingPos.worldPosition);
            this.playAnimation(this.moveAnimation);
        })
        .to(2, {worldPosition: this.sellingPos.worldPosition})
        .call(() => {
            this.playAnimation(this.idleAnimation);
            this.node.eulerAngles = new Vec3(0, this.sellAngle, 0);
            this.state = SellerState.Selling;
            this.timer = 0;
        })
        .start();
    }

    private moveToCollectPoint(){
        tween(this.node)
        .call(() => {
            this.node.lookAt(this.collectPos.worldPosition);
            this.playAnimation(this.moveAnimation);
        })
        .to(2, {worldPosition: this.collectPos.worldPosition})
        .call(() => {
            this.playAnimation(this.idleAnimation);
            this.state = SellerState.Collecting;
            this.timer = 0;
        })
        .start();
    }

    private dropResource(){
        ResourceManager.MoveResource(this.selfStoragePoint, this.targetStorage,  false, 4, new Vec3(0, 0, 0));
    }

    private getResource(){
        ResourceManager.MoveResource(this.woodStoragePoint, this.selfStoragePoint, false, 4, new Vec3(0, 0, 0));
    }

    private sellUpdate(dt: number){
        this.timer += dt;

        if(this.timer >= this.dropInterval && this.selfStoragePoint.amount > 0){
            this.dropResource();
            this.timer = 0;
        }

        if(this.targetStorage.amount <= 0 && this.selfStoragePoint.amount <= 0 && this.woodStoragePoint.amount > 0){
            this.state = SellerState.Move;
            this.moveToCollectPoint();
        }
    }

    private collectUpdate(dt: number){
        this.timer += dt;

        if(this.timer >= this.collectInterval && this.woodStoragePoint.amount > 0){
            this.getResource();
            this.timer = 0;
            this.resetTimeout();
        }

        if(this.selfStoragePoint.amount >= this.selfStoragePoint.capacity)
        {
            this.state = SellerState.Move;
            this.moveToSellPoint();
            this.resetTimeout();
            return;
        }

        if((this.woodStoragePoint.amount <= 0 && this.selfStoragePoint.amount > 0) || this.targetStorage.amount > 0)
        {
            if(this._intervalId != -1) return;
            this.resetTimeout();
            this._intervalId = setTimeout(() => {
                this.resetTimeout();
                if(this.state == SellerState.Move) return;
                this.state = SellerState.Move;
                this.moveToSellPoint();
            }, 2000);
        }
    }

    private resetTimeout(){
        clearTimeout(this._intervalId);
        this._intervalId = -1;
    }

    private playAnimation(animationName: string) {
        if(this._currentAnimation != animationName) {
            this.skeletalAnimation.play(animationName);
            this._currentAnimation = animationName;
        }
    }
}
