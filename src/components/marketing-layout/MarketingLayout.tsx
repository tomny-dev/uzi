import type { HTMLAttributes } from "react";
import { cx } from "../../utils/cx";
import styles from "./marketing-layout.module.css";

/** Use a direct main child between the header and footer. */
export function MarketingLayout({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cx(styles.layout, className)} />;
}

export function MarketingContainer({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cx(styles.container, className)} />;
}
