import type { LoaderFunctionArgs } from "react-router";
import { redirect, Form, useLoaderData } from "react-router";

import { login } from "../../shopify.server";

import styles from "./styles.module.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export default function App() {
  const { showForm } = useLoaderData<typeof loader>();

  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Merge Mate - Duplicate Customer Management</h1>
        <p className={styles.text}>
          Automatically detect and merge duplicate customers in your Shopify store. Keep your customer data clean and organized.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label className={styles.label}>
              <span>Shop domain</span>
              <input className={styles.input} type="text" name="shop" />
              <span>e.g: my-shop-domain.myshopify.com</span>
            </label>
            <button className={styles.button} type="submit">
              Log in
            </button>
          </Form>
        )}
        <ul className={styles.list}>
          <li>
            <strong>Smart Duplicate Detection</strong>. Automatically scan your customer database to find duplicates based on email, phone, name, and address matching.
          </li>
          <li>
            <strong>One-Click Merging</strong>. Easily merge duplicate customer records while preserving order history and important data.
          </li>
          <li>
            <strong>Risk Scoring</strong>. Each potential duplicate is scored so you can confidently merge high-confidence matches first.
          </li>
        </ul>
      </div>
    </div>
  );
}
