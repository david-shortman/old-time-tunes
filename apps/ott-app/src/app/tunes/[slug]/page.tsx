import { pageFor } from '../../directory/page-for';
import { slugsOf } from '../../lib/built';

const { Page, generateMetadata } = pageFor('tune');

export const dynamicParams = false;
export const generateStaticParams = () => slugsOf('tune');
export { generateMetadata };
export default Page;
