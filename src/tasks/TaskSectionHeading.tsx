import {ChevronDown} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';

export default function TaskSectionHeading({icon: Icon,title,description}:{icon:LucideIcon;title:string;description:string}) {
 return <summary className="task-section-heading">
  <span className="task-section-icon" aria-hidden="true"><Icon size={22}/></span>
  <span className="task-section-title"><strong>{title}</strong><span>{description}</span></span>
  <ChevronDown className="task-section-chevron" size={20} aria-hidden="true"/>
 </summary>;
}
