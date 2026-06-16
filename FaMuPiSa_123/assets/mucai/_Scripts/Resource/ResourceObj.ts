import { _decorator, Component, Enum } from 'cc';
import { ResourceType } from '../ResourceManager/ResourceType';

const { ccclass, property } = _decorator;

@ccclass('ResourceObj')
export class ResourceObj extends Component {
    @property({type: Enum(ResourceType)})
    public type: ResourceType = ResourceType.RESOURCE1;
}   